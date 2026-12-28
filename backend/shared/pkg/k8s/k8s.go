// Package k8s loads Kubernetes client configuration the same way in every service:
// the in-cluster service account when running in a pod, otherwise KUBECONFIG or
// ~/.kube/config for local development.
package k8s

import (
	"os"
	"path/filepath"

	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

// KubeconfigPath returns the kubeconfig to use outside a cluster.
func KubeconfigPath() string {
	if p := os.Getenv("KUBECONFIG"); p != "" {
		return p
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".kube", "config")
}

// RestConfig returns the in-cluster config when available, else the kubeconfig file.
func RestConfig() (*rest.Config, error) {
	if cfg, err := rest.InClusterConfig(); err == nil {
		return cfg, nil
	}
	return clientcmd.BuildConfigFromFlags("", KubeconfigPath())
}

// NewClient returns a typed clientset built from RestConfig.
func NewClient() (*kubernetes.Clientset, error) {
	cfg, err := RestConfig()
	if err != nil {
		return nil, err
	}
	return kubernetes.NewForConfig(cfg)
}
