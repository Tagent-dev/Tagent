package approvals

import (
	"context"
	"errors"
	"testing"
	"time"
)

type memStore struct {
	items   map[string]Item
	saves   int
	failing bool
}

func newMemStore(items ...Item) *memStore {
	m := &memStore{items: map[string]Item{}}
	for _, it := range items {
		m.items[it.ID] = it
	}
	return m
}

func (m *memStore) Save(_ context.Context, it Item) error {
	if m.failing {
		return errors.New("db down")
	}
	m.saves++
	m.items[it.ID] = it
	return nil
}

func (m *memStore) Load(context.Context) ([]Item, error) {
	if m.failing {
		return nil, errors.New("db down")
	}
	out := make([]Item, 0, len(m.items))
	for _, it := range m.items {
		out = append(out, it)
	}
	return out, nil
}

func TestPendingRequestSurvivesRestart(t *testing.T) {
	store := newMemStore()
	q1 := New(time.Hour, 10)
	q1.SetPersister(store)
	it := q1.Submit(Request{Action: "restart-pod", Namespace: "prod", Target: "api-1"}, "alice")

	// "Restart": a new queue backed by the same store.
	q2 := New(time.Hour, 10)
	q2.SetPersister(store)
	got := q2.List(Pending)
	if len(got) != 1 || got[0].ID != it.ID || got[0].RequestedBy != "alice" {
		t.Fatalf("pending request was not restored: %+v", got)
	}
	if _, err := q2.Approve(it.ID, "bob"); err != nil {
		t.Fatalf("restored request should be approvable: %v", err)
	}
	if store.items[it.ID].Status != Approved {
		t.Fatalf("the decision was not saved: %+v", store.items[it.ID])
	}
}

func TestDecisionsAreSaved(t *testing.T) {
	store := newMemStore()
	q := New(time.Hour, 10)
	q.SetPersister(store)
	a := q.Submit(Request{Action: "restart-pod", Target: "a"}, "alice")
	b := q.Submit(Request{Action: "restart-pod", Target: "b"}, "alice")
	if _, err := q.Reject(b.ID, "bob", "not now"); err != nil {
		t.Fatal(err)
	}
	if store.items[a.ID].Status != Pending || store.items[b.ID].Status != Rejected || store.items[b.ID].Note != "not now" {
		t.Fatalf("unexpected stored state: %+v / %+v", store.items[a.ID], store.items[b.ID])
	}
}

func TestExpiryWhileDownIsApplied(t *testing.T) {
	old := Item{ID: "APR-1-0001", Status: Pending, RequestedAt: time.Now().Add(-3 * time.Hour), ExpiresAt: time.Now().Add(-2 * time.Hour)}
	q := New(time.Hour, 10)
	q.SetPersister(newMemStore(old))
	if got := q.List(Expired); len(got) != 1 {
		t.Fatalf("a request that expired while the service was down should be expired: %+v", q.List(""))
	}
	if _, err := q.Approve(old.ID, "bob"); !errors.Is(err, ErrNotPending) {
		t.Fatalf("expired request must not be approvable, got %v", err)
	}
}

func TestDatabaseFailureDoesNotBlockApproval(t *testing.T) {
	store := newMemStore()
	q := New(time.Hour, 10)
	q.SetPersister(store)
	it := q.Submit(Request{Action: "restart-pod", Target: "a"}, "alice")
	store.failing = true
	got, err := q.Approve(it.ID, "bob")
	if err != nil || got.Status != Approved {
		t.Fatalf("approval must still work when saving fails: %v %+v", err, got)
	}
}

func TestLoadFailureStartsEmpty(t *testing.T) {
	store := newMemStore()
	store.failing = true
	q := New(time.Hour, 10)
	q.SetPersister(store)
	if n := len(q.List("")); n != 0 {
		t.Fatalf("queue should start empty when loading fails, has %d", n)
	}
}
