package secrets

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

const SecretPrefix = "tagent-integration-"

// SecretStore manages only Tagent integration Secrets in one existing
// namespace. Helm creates the namespace, ServiceAccount, Role and RoleBinding.
type SecretStore struct {
	client    kubernetes.Interface
	namespace string
}

func NewSecretStore() (*SecretStore, error) {
	cfg, err := rest.InClusterConfig()
	if err != nil {
		path := os.Getenv("KUBECONFIG")
		if path == "" {
			home, _ := os.UserHomeDir()
			path = filepath.Join(home, ".kube", "config")
		}
		cfg, err = clientcmd.BuildConfigFromFlags("", path)
		if err != nil {
			return nil, fmt.Errorf("cannot create Kubernetes client: %w", err)
		}
	}
	client, err := kubernetes.NewForConfig(cfg)
	if err != nil {
		return nil, fmt.Errorf("cannot create Kubernetes clientset: %w", err)
	}
	return NewSecretStoreWithClient(client, integrationNamespace()), nil
}
func NewSecretStoreWithClient(client kubernetes.Interface, namespace string) *SecretStore {
	if namespace == "" {
		namespace = "default"
	}
	return &SecretStore{client: client, namespace: namespace}
}

func integrationNamespace() string {
	if v := strings.TrimSpace(os.Getenv("INTEGRATION_SECRET_NAMESPACE")); v != "" {
		return v
	}
	if data, err := os.ReadFile("/var/run/secrets/kubernetes.io/serviceaccount/namespace"); err == nil {
		if v := strings.TrimSpace(string(data)); v != "" {
			return v
		}
	}
	return "default"
}

func (s *SecretStore) SaveCredentials(integrationID string, updates map[string]string) error {
	return s.SaveCredentialsContext(context.Background(), integrationID, updates)
}

// SaveCredentialsContext merges non-empty fields into the current Secret.
// Empty fields preserve the stored value. Unknown keys must be rejected by the
// handler before this method is called.
func (s *SecretStore) SaveCredentialsContext(ctx context.Context, integrationID string, updates map[string]string) error {
	name := SecretPrefix + integrationID
	existing, err := s.client.CoreV1().Secrets(s.namespace).Get(ctx, name, metav1.GetOptions{})
	found := err == nil
	if err != nil && !apierrors.IsNotFound(err) {
		return err
	}
	if apierrors.IsNotFound(err) {
		existing = &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: s.namespace, Labels: map[string]string{
				"app.kubernetes.io/managed-by": "tagent", "tagent.ai/component": "integration", "tagent.ai/integration-id": integrationID,
			}},
			Type: corev1.SecretTypeOpaque,
			Data: map[string][]byte{},
		}
	}
	if existing.Data == nil {
		existing.Data = map[string][]byte{}
	}
	for key, value := range updates {
		if strings.TrimSpace(value) == "" {
			continue
		}
		existing.Data[key] = []byte(value)
	}
	if !found {
		_, err = s.client.CoreV1().Secrets(s.namespace).Create(ctx, existing, metav1.CreateOptions{})
	} else {
		_, err = s.client.CoreV1().Secrets(s.namespace).Update(ctx, existing, metav1.UpdateOptions{})
	}
	return err
}

func (s *SecretStore) GetCredentials(integrationID string) (map[string]string, error) {
	return s.GetCredentialsContext(context.Background(), integrationID)
}

func (s *SecretStore) GetCredentialsContext(ctx context.Context, integrationID string) (map[string]string, error) {
	secret, err := s.client.CoreV1().Secrets(s.namespace).Get(ctx, SecretPrefix+integrationID, metav1.GetOptions{})
	if err != nil {
		return nil, err
	}
	out := make(map[string]string, len(secret.Data))
	for key, value := range secret.Data {
		out[key] = string(value)
	}
	return out, nil
}

// FieldState exposes only presence plus non-secret values. Secret values never
// leave the notification service.
type FieldState struct {
	HasValue bool   `json:"has_value"`
	Value    string `json:"value,omitempty"`
}

func (s *SecretStore) GetFieldStates(integrationID string, fields []FieldDef) map[string]FieldState {
	states := map[string]FieldState{}
	credentials, err := s.GetCredentials(integrationID)
	if err != nil {
		return states
	}
	for _, field := range fields {
		value := credentials[field.Key]
		state := FieldState{HasValue: value != ""}
		if !field.Secret {
			state.Value = value
		}
		states[field.Key] = state
	}
	return states
}

func (s *SecretStore) DeleteCredentials(integrationID string) error {
	err := s.client.CoreV1().Secrets(s.namespace).Delete(context.Background(), SecretPrefix+integrationID, metav1.DeleteOptions{})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

func (s *SecretStore) HasCredentials(integrationID string) bool {
	_, err := s.client.CoreV1().Secrets(s.namespace).Get(context.Background(), SecretPrefix+integrationID, metav1.GetOptions{})
	return err == nil
}

func (s *SecretStore) ListConfiguredIntegrations() ([]string, error) {
	items, err := s.client.CoreV1().Secrets(s.namespace).List(context.Background(), metav1.ListOptions{LabelSelector: "tagent.ai/component=integration"})
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(items.Items))
	for _, item := range items.Items {
		ids = append(ids, strings.TrimPrefix(item.Name, SecretPrefix))
	}
	sort.Strings(ids)
	return ids, nil
}
