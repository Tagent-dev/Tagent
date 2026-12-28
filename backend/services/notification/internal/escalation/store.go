package escalation

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

const workflowKey = "workflow.json"

type KubeStore struct {
	client          kubernetes.Interface
	namespace, name string
}

func NewKubeStore() (Persister, error) {
	if path := strings.TrimSpace(os.Getenv("NOTIFICATION_WORKFLOW_FILE")); path != "" {
		return NewFileStore(path), nil
	}
	cfg, err := rest.InClusterConfig()
	if err != nil {
		p := os.Getenv("KUBECONFIG")
		if p == "" {
			h, _ := os.UserHomeDir()
			p = filepath.Join(h, ".kube", "config")
		}
		cfg, err = clientcmd.BuildConfigFromFlags("", p)
		if err != nil {
			return nil, err
		}
	}
	c, err := kubernetes.NewForConfig(cfg)
	if err != nil {
		return nil, err
	}
	ns := strings.TrimSpace(os.Getenv("INTEGRATION_SECRET_NAMESPACE"))
	if ns == "" {
		ns = "default"
	}
	name := strings.TrimSpace(os.Getenv("NOTIFICATION_WORKFLOW_CONFIGMAP"))
	if name == "" {
		name = "tagent-notification-workflow"
	}
	return &KubeStore{client: c, namespace: ns, name: name}, nil
}
func NewKubeStoreWithClient(c kubernetes.Interface, ns, name string) *KubeStore {
	return &KubeStore{client: c, namespace: ns, name: name}
}
func (s *KubeStore) Load(ctx context.Context, fallback Config) (WorkflowDocument, error) {
	cm, err := s.client.CoreV1().ConfigMaps(s.namespace).Get(ctx, s.name, metav1.GetOptions{})
	if err != nil {
		return WorkflowDocument{}, err
	}
	raw := cm.Data[workflowKey]
	if strings.TrimSpace(raw) == "" {
		doc := LegacyWorkflow(fallback)
		doc.ResourceVersion = cm.ResourceVersion
		doc.StorageAvailable = true
		return doc, nil
	}
	var doc WorkflowDocument
	if err := json.Unmarshal([]byte(raw), &doc); err != nil {
		return WorkflowDocument{}, fmt.Errorf("decode workflow: %w", err)
	}
	doc.ResourceVersion = cm.ResourceVersion
	doc.StorageAvailable = true
	return doc, nil
}
func (s *KubeStore) Save(ctx context.Context, doc WorkflowDocument) (WorkflowDocument, error) {
	cm, err := s.client.CoreV1().ConfigMaps(s.namespace).Get(ctx, s.name, metav1.GetOptions{})
	if err != nil {
		return WorkflowDocument{}, err
	}
	if doc.ResourceVersion != "" && doc.ResourceVersion != cm.ResourceVersion {
		return WorkflowDocument{}, fmt.Errorf("workflow was changed by another user")
	}
	doc.ResourceVersion = ""
	doc.StorageAvailable = true
	data, err := json.Marshal(doc)
	if err != nil {
		return WorkflowDocument{}, err
	}
	if cm.Data == nil {
		cm.Data = map[string]string{}
	}
	cm.Data[workflowKey] = string(data)
	updated, err := s.client.CoreV1().ConfigMaps(s.namespace).Update(ctx, cm, metav1.UpdateOptions{})
	if err != nil {
		if apierrors.IsConflict(err) {
			return WorkflowDocument{}, fmt.Errorf("workflow was changed by another user")
		}
		return WorkflowDocument{}, err
	}
	doc.ResourceVersion = updated.ResourceVersion
	return doc, nil
}

var _ = corev1.ConfigMap{}

// FileStore is an explicit local-development fallback. It is used only when
// NOTIFICATION_WORKFLOW_FILE is set; Helm deployments continue to use KubeStore.
type FileStore struct {
	path string
	mu   sync.Mutex
}

func NewFileStore(path string) *FileStore { return &FileStore{path: path} }
func (s *FileStore) Load(_ context.Context, fallback Config) (WorkflowDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if os.IsNotExist(err) {
		doc := LegacyWorkflow(fallback)
		doc.ResourceVersion = "local-1"
		doc.StorageAvailable = true
		return doc, nil
	}
	if err != nil {
		return WorkflowDocument{}, err
	}
	var doc WorkflowDocument
	if err := json.Unmarshal(data, &doc); err != nil {
		return WorkflowDocument{}, err
	}
	doc.StorageAvailable = true
	if doc.ResourceVersion == "" {
		doc.ResourceVersion = "local-1"
	}
	return doc, nil
}
func (s *FileStore) Save(_ context.Context, doc WorkflowDocument) (WorkflowDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	current := "local-1"
	if data, err := os.ReadFile(s.path); err == nil {
		var old WorkflowDocument
		if json.Unmarshal(data, &old) == nil && old.ResourceVersion != "" {
			current = old.ResourceVersion
		}
	}
	if doc.ResourceVersion != "" && doc.ResourceVersion != current {
		return WorkflowDocument{}, fmt.Errorf("workflow was changed by another user")
	}
	var n int
	fmt.Sscanf(current, "local-%d", &n)
	doc.ResourceVersion = fmt.Sprintf("local-%d", n+1)
	doc.StorageAvailable = true
	data, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return WorkflowDocument{}, err
	}
	if err := os.WriteFile(s.path, data, 0600); err != nil {
		return WorkflowDocument{}, err
	}
	return doc, nil
}
