package integrations

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/secrets"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func testService(t *testing.T, endpoint string) *Service {
	t.Helper()
	t.Setenv("ALLOW_INSECURE_INTEGRATION_URLS", "true")
	client := fake.NewSimpleClientset(&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Name: secrets.SecretPrefix + "teams", Namespace: "tagent"}, Data: map[string][]byte{"webhook_url": []byte(endpoint)}})
	resolver := NewCredentialResolver(secrets.NewSecretStoreWithClient(client, "tagent"))
	registry, err := providers.NewRegistry(&http.Client{}, resolver)
	if err != nil {
		t.Fatal(err)
	}
	return NewService(registry, resolver)
}

func TestIntegrationRoutesPerformRealTestAndSend(t *testing.T) {
	gin.SetMode(gin.TestMode)
	calls := 0
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Method != http.MethodPost {
			t.Errorf("method %s", r.Method)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer provider.Close()
	r := gin.New()
	RegisterRoutes(r, testService(t, provider.URL))

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/integrations", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"status":"configured"`) {
		t.Fatalf("list: %d %s", w.Code, w.Body.String())
	}

	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/integrations/teams/test", nil))
	if w.Code != http.StatusOK || calls != 1 {
		t.Fatalf("test: code=%d calls=%d body=%s", w.Code, calls, w.Body.String())
	}

	w = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/integrations/teams/send", strings.NewReader(`{"title":"Incident","body":"Details"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK || calls != 2 {
		t.Fatalf("send: code=%d calls=%d body=%s", w.Code, calls, w.Body.String())
	}
	var result providers.Result
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Status != providers.StatusSucceeded {
		t.Fatalf("result=%+v err=%v", result, err)
	}
}

func TestUnconfiguredProviderTestIsRejectedWithoutNetworkCall(t *testing.T) {
	registry, _ := providers.NewRegistry(&http.Client{}, providers.StaticCredentialSource{})
	service := NewService(registry, NewCredentialResolver(nil))
	gin.SetMode(gin.TestMode)
	r := gin.New()
	RegisterRoutes(r, service)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/integrations/github/test", nil))
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
}
