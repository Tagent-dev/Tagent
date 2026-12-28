package escalation

import (
	"context"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestKubeStoreSeedsFromRealConfigAndPersists(t *testing.T) {
	client := fake.NewSimpleClientset(&corev1.ConfigMap{ObjectMeta: metav1.ObjectMeta{Name: "workflow", Namespace: "ns", ResourceVersion: "1"}, Data: map[string]string{}})
	s := NewKubeStoreWithClient(client, "ns", "workflow")
	cfg := Config{Enabled: true, MinSeverity: "high", PhoneDelayMin: 4, AutoFixDelayMin: 12}
	doc, err := s.Load(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.Stages) != 5 || doc.Stages[2].WaitSeconds != 240 {
		t.Fatalf("doc=%+v", doc)
	}
	doc.Stages = append(doc.Stages[:4], StageDefinition{ID: "custom", Label: "Custom review", Kind: StageManualReview, TargetMode: TargetDefault, Enabled: true})
	saved, err := s.Save(context.Background(), doc)
	if err != nil {
		t.Fatal(err)
	}
	if saved.ResourceVersion == "" {
		t.Fatal("missing resource version")
	}
	loaded, err := s.Load(context.Background(), cfg)
	if err != nil || len(loaded.Stages) != 5 || loaded.Stages[4].ID != "custom" {
		t.Fatalf("loaded=%+v err=%v", loaded, err)
	}
}
func TestKubeStoreRejectsStaleResourceVersion(t *testing.T) {
	client := fake.NewSimpleClientset(&corev1.ConfigMap{ObjectMeta: metav1.ObjectMeta{Name: "workflow", Namespace: "ns", ResourceVersion: "2"}, Data: map[string]string{}})
	s := NewKubeStoreWithClient(client, "ns", "workflow")
	_, err := s.Save(context.Background(), WorkflowDocument{ResourceVersion: "1"})
	if err == nil {
		t.Fatal("expected conflict")
	}
}

func TestFileStorePersists(t *testing.T) {
	path := t.TempDir() + "/workflow.json"
	s := NewFileStore(path)
	cfg := Config{MinSeverity: "high"}
	doc, err := s.Load(context.Background(), cfg)
	if err != nil || !doc.StorageAvailable {
		t.Fatal(err)
	}
	doc.Stages = []StageDefinition{{ID: "x", Label: "Custom", Kind: StageManualReview, TargetMode: TargetDefault, Enabled: true}}
	saved, err := s.Save(context.Background(), doc)
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := s.Load(context.Background(), cfg)
	if err != nil || loaded.ResourceVersion != saved.ResourceVersion || loaded.Stages[0].Label != "Custom" {
		t.Fatalf("loaded=%+v err=%v", loaded, err)
	}
}
