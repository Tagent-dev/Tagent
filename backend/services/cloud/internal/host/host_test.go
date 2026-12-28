package host

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func node(name, pid string, labels map[string]string) *corev1.Node {
	return &corev1.Node{ObjectMeta: metav1.ObjectMeta{Name: name, Labels: labels}, Spec: corev1.NodeSpec{ProviderID: pid}}
}

// redirect sends every outbound request to a test server, keeping the path.
func redirect(srv *httptest.Server) *http.Client {
	u, _ := url.Parse(srv.URL)
	return &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		r2 := r.Clone(r.Context())
		r2.URL.Scheme, r2.URL.Host = u.Scheme, u.Host
		r2.Header.Set("X-Orig-Host", r.URL.Host)
		return http.DefaultTransport.RoundTrip(r2)
	})}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestAWSDetectedAndVerified(t *testing.T) {
	d := &Detector{
		Kube: fake.NewSimpleClientset(node("ip-10-0-1-5", "aws:///us-east-1a/i-0abc", map[string]string{
			"topology.kubernetes.io/region": "us-east-1", "topology.kubernetes.io/zone": "us-east-1a", "alpha.eksctl.io/cluster-name": "prod"})),
		VerifyAWS: func(ctx context.Context, region string) (string, string, error) {
			return "123456789012", "arn:aws:sts::123456789012:assumed-role/tagent/abc", nil
		},
	}
	h, err := d.Get(context.Background(), true)
	if err != nil {
		t.Fatal(err)
	}
	if h.Provider != "aws" || h.Service != "EKS" || h.AccountID != "123456789012" || h.Region != "us-east-1" || h.Cluster != "prod" || !h.Identity.Verified {
		t.Fatalf("unexpected %+v", h)
	}
}

func TestAWSWithoutIdentityIsHonest(t *testing.T) {
	d := &Detector{
		Kube: fake.NewSimpleClientset(node("n1", "aws:///us-west-2b/i-1", nil)),
		VerifyAWS: func(context.Context, string) (string, string, error) {
			return "", "", errors.New("no EC2 IMDS role found")
		},
	}
	h, _ := d.Get(context.Background(), true)
	if h.Provider != "aws" || h.Identity.Verified || h.Identity.Error == "" || h.Identity.Hint == "" || h.AccountID != "" {
		t.Fatalf("expected unverified AWS with hint, got %+v", h)
	}
}

func TestAzureFromProviderIDAndIMDS(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "/metadata/identity/oauth2/token"):
			if r.Header.Get("Metadata") != "true" {
				w.WriteHeader(400)
				return
			}
			_, _ = w.Write([]byte(`{"access_token":"t","client_id":"11111111-2222-3333-4444-555555555555"}`))
		case strings.HasPrefix(r.URL.Path, "/subscriptions/"):
			if r.Header.Get("Authorization") != "Bearer t" {
				w.WriteHeader(401)
				return
			}
			_, _ = w.Write([]byte(`{"displayName":"Contoso Prod","state":"Enabled"}`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	t.Setenv("AZURE_FEDERATED_TOKEN_FILE", "")
	pid := "azure:///subscriptions/9E678EA6-2B05-4AA6-9D08-949BA1ED5E23/resourceGroups/MC_rg-prod_aks-prod_eastus2/providers/Microsoft.Compute/virtualMachineScaleSets/aks-nodepool1-1/virtualMachines/0"
	d := &Detector{Kube: fake.NewSimpleClientset(node("aks-1", pid, map[string]string{"topology.kubernetes.io/region": "eastus2"})), HTTP: redirect(srv)}
	h, _ := d.Get(context.Background(), true)
	if h.Provider != "azure" || h.AccountID != "9e678ea6-2b05-4aa6-9d08-949ba1ed5e23" || h.Cluster != "aks-prod" || h.AccountName != "Contoso Prod" || !h.Identity.Verified || h.Identity.Source != "node_identity" {
		t.Fatalf("unexpected %+v", h)
	}
}

func TestGCPFromMetadata(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Metadata-Flavor") != "Google" {
			w.WriteHeader(403)
			return
		}
		switch r.URL.Path {
		case "/computeMetadata/v1/instance/service-accounts/default/email":
			_, _ = w.Write([]byte("tagent@my-proj.iam.gserviceaccount.com"))
		case "/computeMetadata/v1/instance/service-accounts/default/token":
			_, _ = w.Write([]byte(`{"access_token":"x"}`))
		case "/computeMetadata/v1/project/project-id":
			_, _ = w.Write([]byte("my-proj"))
		case "/computeMetadata/v1/instance/attributes/cluster-name":
			_, _ = w.Write([]byte("gke-prod"))
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	d := &Detector{Kube: fake.NewSimpleClientset(node("gke-1", "gce://my-proj/us-central1-a/gke-node-1", nil)), HTTP: redirect(srv)}
	h, _ := d.Get(context.Background(), true)
	if h.Provider != "gcp" || h.AccountID != "my-proj" || h.Region != "us-central1" || h.Cluster != "gke-prod" || !h.Identity.Verified || h.Identity.Source != "pod_identity" {
		t.Fatalf("unexpected %+v", h)
	}
}

func TestKindIsLocal(t *testing.T) {
	d := &Detector{Kube: fake.NewSimpleClientset(node("c", "kind://docker/tagent-e2e/tagent-e2e-control-plane", nil))}
	h, _ := d.Get(context.Background(), true)
	if h.Provider != "kind" || h.Cluster != "tagent-e2e" || h.Identity.Verified {
		t.Fatalf("unexpected %+v", h)
	}
}
