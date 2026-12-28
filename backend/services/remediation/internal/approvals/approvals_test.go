package approvals

import (
	"errors"
	"testing"
	"time"
)

func newQ() (*Queue, *time.Time) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	q := New(time.Hour, 5)
	q.now = func() time.Time { return now }
	return q, &now
}

func req(target string) Request {
	return Request{Action: "restart-pod", Namespace: "prod", Target: target}
}

func TestSubmitThenApprove(t *testing.T) {
	q, _ := newQ()
	it := q.Submit(req("api-1"), "alice")
	if it.Status != Pending || it.ID == "" {
		t.Fatalf("unexpected: %+v", it)
	}
	got, err := q.Approve(it.ID, "bob")
	if err != nil || got.Status != Approved || got.DecidedBy != "bob" || got.DecidedAt == nil {
		t.Fatalf("approve: %+v %v", got, err)
	}
	if _, err := q.Approve(it.ID, "carol"); !errors.Is(err, ErrNotPending) {
		t.Fatalf("a decided request must not be decided twice: %v", err)
	}
}

func TestRequesterCannotApproveOwnRequest(t *testing.T) {
	q, _ := newQ()
	it := q.Submit(req("a"), "alice")
	if _, err := q.Approve(it.ID, "alice"); !errors.Is(err, ErrSelfApproval) {
		t.Fatalf("expected ErrSelfApproval, got %v", err)
	}
	// Still pending, so someone else can approve it.
	if _, err := q.Approve(it.ID, "bob"); err != nil {
		t.Fatalf("another person should be able to approve: %v", err)
	}
	// Unknown identities cannot be compared, so they are not blocked.
	anon := q.Submit(req("b"), "")
	if _, err := q.Approve(anon.ID, ""); err != nil {
		t.Fatalf("two unknown identities must not be treated as the same person: %v", err)
	}
}

func TestRequesterMayWithdrawByRejecting(t *testing.T) {
	q, _ := newQ()
	it := q.Submit(req("a"), "alice")
	got, err := q.Reject(it.ID, "alice", "changed my mind")
	if err != nil || got.Status != Rejected || got.Note != "changed my mind" {
		t.Fatalf("reject: %+v %v", got, err)
	}
}

func TestPendingRequestsExpire(t *testing.T) {
	q, now := newQ()
	it := q.Submit(req("a"), "alice")
	*now = now.Add(61 * time.Minute)
	if _, err := q.Approve(it.ID, "bob"); !errors.Is(err, ErrNotPending) {
		t.Fatalf("an expired request must not be approvable: %v", err)
	}
	items := q.List("")
	if len(items) != 1 || items[0].Status != Expired {
		t.Fatalf("expected one expired item: %+v", items)
	}
}

func TestListFiltersAndOrders(t *testing.T) {
	q, now := newQ()
	first := q.Submit(req("a"), "x")
	*now = now.Add(time.Minute)
	second := q.Submit(req("b"), "x")
	if _, err := q.Reject(first.ID, "y", ""); err != nil {
		t.Fatal(err)
	}
	pending := q.List(Pending)
	if len(pending) != 1 || pending[0].ID != second.ID {
		t.Fatalf("pending filter: %+v", pending)
	}
	all := q.List("")
	if len(all) != 2 || all[0].ID != second.ID {
		t.Fatalf("newest first: %+v", all)
	}
}

func TestUnknownIDAndTrim(t *testing.T) {
	q, now := newQ()
	if _, err := q.Approve("nope", "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("got %v", err)
	}
	var keepPending Item
	for i := 0; i < 10; i++ {
		*now = now.Add(time.Second)
		it := q.Submit(req("t"), "x")
		if i == 0 {
			keepPending = it
			continue
		}
		_, _ = q.Reject(it.ID, "y", "")
	}
	if n := len(q.List("")); n > 5 {
		t.Fatalf("queue should be trimmed to its max, has %d", n)
	}
	if got := q.List(Pending); len(got) != 1 || got[0].ID != keepPending.ID {
		t.Fatalf("trimming must never drop a pending request: %+v", got)
	}
}
