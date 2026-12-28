package escalation

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
)

type fakeSender struct {
	mu       sync.Mutex
	ids      []string
	messages []providers.Message
}

func (f *fakeSender) Send(_ context.Context, id string, m providers.Message) (providers.Result, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.ids = append(f.ids, id)
	f.messages = append(f.messages, m)
	return providers.Result{ProviderID: id, Status: providers.StatusSucceeded, Delivered: 1}, nil
}

type memoryStore struct{ doc WorkflowDocument }

func (m *memoryStore) Load(_ context.Context, c Config) (WorkflowDocument, error) {
	if len(m.doc.Stages) == 0 {
		m.doc = LegacyWorkflow(c)
		m.doc.ResourceVersion = "1"
		m.doc.StorageAvailable = true
	}
	return m.doc, nil
}
func (m *memoryStore) Save(_ context.Context, d WorkflowDocument) (WorkflowDocument, error) {
	d.ResourceVersion = "2"
	d.StorageAvailable = true
	m.doc = d
	return d, nil
}

type inspector struct{}

func (inspector) Supports(id string) bool                 { return id == "slack" || id == "email" || id == "twilio" }
func (inspector) Configured(context.Context, string) bool { return true }

func TestDynamicWorkflowExecutesInOrder(t *testing.T) {
	sender := &fakeSender{}
	store := &memoryStore{doc: WorkflowDocument{SchemaVersion: 1, ResourceVersion: "1", StorageAvailable: true, Policy: Config{Enabled: true, MinSeverity: "high", PrimaryEmail: "a@b.com"}, Stages: []StageDefinition{{ID: "a", Label: "Slack", Kind: StageNotify, ProviderID: "slack", TargetMode: TargetDefault, Enabled: true}, {ID: "b", Label: "Email", Kind: StageNotify, ProviderID: "email", TargetMode: TargetPrimaryEmail, Enabled: true}, {ID: "c", Label: "Review", Kind: StageManualReview, ProviderID: "slack", TargetMode: TargetDefault, Enabled: true}}}}
	e := New(store.doc.Policy, sender, store, inspector{})
	a := e.Trigger("INC-1", "API down", "critical")
	if a == nil {
		t.Fatal("not triggered")
	}
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		if len(e.GetHistory()) == 1 {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	h := e.GetHistory()
	if len(h) != 1 || h[0].Status != "manual_action_required" || len(h[0].Steps) != 3 {
		t.Fatalf("history=%+v", h)
	}
	want := []string{"slack", "email", "slack"}
	for i := range want {
		if sender.ids[i] != want[i] {
			t.Fatalf("calls=%v", sender.ids)
		}
	}
}
func TestWorkflowValidation(t *testing.T) {
	e := New(Config{Enabled: false, MinSeverity: "high"}, &fakeSender{}, &memoryStore{}, inspector{})
	bad := WorkflowDocument{Policy: Config{Enabled: true, MinSeverity: "high"}, Stages: []StageDefinition{{ID: "x", Label: "Review", Kind: StageManualReview, TargetMode: TargetDefault, Enabled: true}, {ID: "y", Label: "Slack", Kind: StageNotify, ProviderID: "slack", TargetMode: TargetDefault, Enabled: true}}}
	if err := e.ValidateWorkflow(context.Background(), bad); err == nil {
		t.Fatal("manual review must be terminal")
	}
	bad.Stages = []StageDefinition{{ID: "x", Label: "Unknown", Kind: StageNotify, ProviderID: "unknown", TargetMode: TargetDefault, Enabled: true}}
	if err := e.ValidateWorkflow(context.Background(), bad); err == nil {
		t.Fatal("unknown provider accepted")
	}
}
func TestActiveKeepsWorkflowSnapshot(t *testing.T) {
	store := &memoryStore{doc: WorkflowDocument{ResourceVersion: "1", Policy: Config{Enabled: true, MinSeverity: "high"}, Stages: []StageDefinition{{ID: "a", Label: "A", Kind: StageNotify, ProviderID: "slack", WaitSeconds: 10, TargetMode: TargetDefault, Enabled: true}}}}
	e := New(store.doc.Policy, &fakeSender{}, store, inspector{})
	a := e.Trigger("I", "T", "high")
	if a.PlannedStageCount != 1 {
		t.Fatal(a.PlannedStageCount)
	}
	doc := e.GetWorkflow()
	doc.Stages = append(doc.Stages, StageDefinition{ID: "b", Label: "B", Kind: StageManualReview, TargetMode: TargetDefault, Enabled: true})
	if _, err := e.SaveWorkflow(context.Background(), doc); err != nil {
		t.Fatal(err)
	}
	active := e.GetActive()
	if active[0].PlannedStageCount != 1 {
		t.Fatalf("active plan changed: %+v", active[0])
	}
	e.Acknowledge("I", "tester")
}
