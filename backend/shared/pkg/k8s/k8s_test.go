package k8s

import (
	"path/filepath"
	"testing"
)

func TestKubeconfigPathPrefersEnv(t *testing.T) {
	t.Setenv("KUBECONFIG", "/tmp/custom-config")
	if got := KubeconfigPath(); got != "/tmp/custom-config" {
		t.Fatalf("got %q", got)
	}
}

func TestKubeconfigPathDefaultsToHome(t *testing.T) {
	t.Setenv("KUBECONFIG", "")
	t.Setenv("HOME", "/home/tester")
	t.Setenv("USERPROFILE", "/home/tester")
	if got := KubeconfigPath(); filepath.Base(got) != "config" || filepath.Base(filepath.Dir(got)) != ".kube" {
		t.Fatalf("unexpected default path %q", got)
	}
}

func TestRestConfigErrorsWhenNoClusterOrFile(t *testing.T) {
	t.Setenv("KUBECONFIG", filepath.Join(t.TempDir(), "missing"))
	t.Setenv("KUBERNETES_SERVICE_HOST", "")
	if _, err := RestConfig(); err == nil {
		t.Fatal("expected an error when there is no cluster and no kubeconfig")
	}
}
