package secrets

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestSaveCredentialsMergesAndPreservesBlanks(t *testing.T) {
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: SecretPrefix + "github", Namespace: "tagent"}, Data: map[string][]byte{"token": []byte("old-secret"), "owner": []byte("old")}})
	store := NewSecretStoreWithClient(client, "tagent")
	if err := store.SaveCredentialsContext(context.Background(), "github", map[string]string{"token": "", "owner": "new", "repo": "app"}); err != nil {
		t.Fatal(err)
	}
	got, err := store.GetCredentials("github")
	if err != nil {
		t.Fatal(err)
	}
	if got["token"] != "old-secret" || got["owner"] != "new" || got["repo"] != "app" {
		t.Fatalf("unexpected credentials: %#v", got)
	}
}

func TestFieldStatesNeverReturnsSecrets(t *testing.T) {
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: SecretPrefix + "github", Namespace: "tagent"}, Data: map[string][]byte{"token": []byte("top-secret"), "owner": []byte("tagent")}})
	store := NewSecretStoreWithClient(client, "tagent")
	states := store.GetFieldStates("github", IntegrationConfigs["github"].Fields)
	if !states["token"].HasValue || states["token"].Value != "" {
		t.Fatalf("secret leaked: %#v", states["token"])
	}
	if states["owner"].Value != "tagent" {
		t.Fatalf("non-secret should be returned: %#v", states["owner"])
	}
	data, _ := json.Marshal(states)
	if strings.Contains(string(data), "top-secret") {
		t.Fatal("serialized field state leaked a secret")
	}
}

func TestValidateCredentialsAlternatives(t *testing.T) {
	if err := ValidateCredentials("slack", map[string]string{}); err == nil {
		t.Fatal("Slack needs a webhook or bot token")
	}
	if err := ValidateCredentials("slack", map[string]string{"bot_token": "x"}); err == nil {
		t.Fatal("bot token needs a channel")
	}
	if err := ValidateCredentials("slack", map[string]string{"webhook_url": "https://example.test"}); err != nil {
		t.Fatal(err)
	}
	if err := ValidateCredentials("github", map[string]string{"token": "x", "owner": "o"}); err == nil {
		t.Fatal("repository is required")
	}
}

func TestConfigGetReturnsMetadataOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: SecretPrefix + "github", Namespace: "tagent"}, Data: map[string][]byte{"token": []byte("top-secret"), "owner": []byte("tagent"), "repo": []byte("app")}})
	r := gin.New()
	RegisterSecretRoutes(r, NewSecretStoreWithClient(client, "tagent"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/integrations/config/github", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), "top-secret") || strings.Contains(w.Body.String(), "••") {
		t.Fatalf("unsafe response: %s", w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"has_value":true`) {
		t.Fatalf("stored indicator missing: %s", w.Body.String())
	}
}

func TestConfigPostRejectsUnknownAndMaskedFields(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	RegisterSecretRoutes(r, NewSecretStoreWithClient(fake.NewSimpleClientset(), "tagent"))
	for _, body := range []string{`{"token":"x","owner":"o","repo":"r","extra":"bad"}`, `{"token":"abcd••••efgh","owner":"o","repo":"r"}`} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/integrations/config/github", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		r.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("body %s: status %d: %s", body, w.Code, w.Body.String())
		}
	}
}
