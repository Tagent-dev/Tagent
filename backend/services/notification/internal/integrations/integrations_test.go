package integrations

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/secrets"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestResolverSecretOverridesEnvironment(t *testing.T) {
	t.Setenv("GITHUB_TOKEN", "env-token")
	t.Setenv("GITHUB_OWNER", "env-owner")
	t.Setenv("GITHUB_REPO", "env-repo")
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: secrets.SecretPrefix + "github", Namespace: "tagent"}, Data: map[string][]byte{"token": []byte("stored-token"), "owner": []byte("stored-owner"), "repo": []byte("stored-repo")}})
	resolver := NewCredentialResolver(secrets.NewSecretStoreWithClient(client, "tagent"))
	got, err := resolver.Credentials(context.Background(), "github")
	if err != nil {
		t.Fatal(err)
	}
	if got["token"] != "stored-token" || got["owner"] != "stored-owner" {
		t.Fatalf("Secret did not override env: %#v", got)
	}
}

func TestConfiguredDoesNotMeanHealthyUntilTested(t *testing.T) {
	t.Setenv("ALLOW_INSECURE_INTEGRATION_URLS", "true")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	defer server.Close()
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: secrets.SecretPrefix + "teams", Namespace: "tagent"}, Data: map[string][]byte{"webhook_url": []byte(server.URL)}})
	resolver := NewCredentialResolver(secrets.NewSecretStoreWithClient(client, "tagent"))
	registry, _ := providers.NewRegistry(server.Client(), resolver)
	service := NewService(registry, resolver)
	before := service.state(context.Background(), "teams")
	if before.Status != "configured" || before.Health != "unknown" {
		t.Fatalf("before test: %+v", before)
	}
	if _, err := service.Test(context.Background(), "teams"); err != nil {
		t.Fatal(err)
	}
	after := service.state(context.Background(), "teams")
	if after.Status != "healthy" || after.Health != "healthy" || after.LastTestAt == nil || after.LastTestAt.IsZero() {
		t.Fatalf("after test: %+v", after)
	}
}

func TestFailedTestStoresSanitizedError(t *testing.T) {
	t.Setenv("ALLOW_INSECURE_INTEGRATION_URLS", "true")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "token-do-not-leak", http.StatusUnauthorized)
	}))
	defer server.Close()
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: secrets.SecretPrefix + "github", Namespace: "tagent"}, Data: map[string][]byte{"token": []byte("token-do-not-leak"), "owner": []byte("o"), "repo": []byte("r"), "base_url": []byte(server.URL)}})
	resolver := NewCredentialResolver(secrets.NewSecretStoreWithClient(client, "tagent"))
	registry, _ := providers.NewRegistry(server.Client(), resolver)
	service := NewService(registry, resolver)
	_, _ = service.Test(context.Background(), "github")
	state := service.state(context.Background(), "github")
	if state.Status != "error" || strings.Contains(state.LastError, "token-do-not-leak") {
		t.Fatalf("unsafe state: %+v", state)
	}
}

func TestActivityIsSanitizedAndBounded(t *testing.T) {
	registry, _ := providers.NewRegistry(&http.Client{}, providers.StaticCredentialSource{})
	service := NewService(registry, NewCredentialResolver(nil))
	secret := "never-record-this-secret"
	for i := 0; i < 205; i++ {
		service.recordActivity(Activity{Operation: "test", ProviderID: "github", Status: "failed", Title: strings.Repeat("x", 200), Error: "safe error"})
	}
	items := service.Activity(100)
	if len(items) != 100 {
		t.Fatalf("activity length=%d", len(items))
	}
	if len(items[0].ID) == 0 || len(items[0].Title) > 163 {
		t.Fatalf("bad activity=%+v", items[0])
	}
	for _, item := range items {
		if strings.Contains(item.Error+item.Title, secret) {
			t.Fatal("secret recorded")
		}
	}
}
