// Package approvals holds remediation requests that must be approved by a person
// before they run (REMEDIATION_MODE=approval-required).
//
// The queue lives in memory. Attach a Persister (SetPersister) and every change is
// also saved, so pending requests survive a restart. Without one, pending requests
// are lost on restart. Every decision is also written to the audit log by the caller.
package approvals

import (
	"errors"
	"fmt"
	"sort"
	"sync"
	"time"
)

// Status of a queued request.
const (
	Pending  = "pending"
	Approved = "approved"
	Rejected = "rejected"
	Expired  = "expired"
)

var (
	ErrNotFound     = errors.New("approval request not found")
	ErrNotPending   = errors.New("request is no longer pending")
	ErrSelfApproval = errors.New("a request cannot be approved by the person who made it")
)

// Request is what the caller wants to run once approved. It is copied as-is.
type Request struct {
	Action     string `json:"action"`
	Namespace  string `json:"namespace"`
	Target     string `json:"target"`
	Reason     string `json:"reason,omitempty"`
	Replicas   *int32 `json:"replicas,omitempty"`
	Force      bool   `json:"force,omitempty"`
	IncidentID string `json:"incident_id,omitempty"`
}

// Item is one queue entry.
type Item struct {
	ID          string     `json:"id"`
	Request     Request    `json:"request"`
	Status      string     `json:"status"`
	RequestedBy string     `json:"requested_by,omitempty"`
	RequestedAt time.Time  `json:"requested_at"`
	ExpiresAt   time.Time  `json:"expires_at"`
	DecidedBy   string     `json:"decided_by,omitempty"`
	DecidedAt   *time.Time `json:"decided_at,omitempty"`
	Note        string     `json:"note,omitempty"`
}

// Queue is safe for concurrent use.
type Queue struct {
	mu    sync.Mutex
	items map[string]*Item
	ttl   time.Duration
	max   int
	now   func() time.Time
	seq   int
	store Persister
}

// New returns a queue. Requests expire after ttl; at most max decided items are kept.
func New(ttl time.Duration, max int) *Queue {
	if ttl <= 0 {
		ttl = time.Hour
	}
	if max <= 0 {
		max = 200
	}
	return &Queue{items: map[string]*Item{}, ttl: ttl, max: max, now: time.Now}
}

func (q *Queue) expire() {
	now := q.now()
	for _, it := range q.items {
		if it.Status == Pending && !now.Before(it.ExpiresAt) {
			it.Status = Expired
			t := now
			it.DecidedAt = &t
			q.save(it)
		}
	}
}

// Submit queues a request. requestedBy may be empty when the caller is unknown.
func (q *Queue) Submit(r Request, requestedBy string) Item {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.expire()
	q.seq++
	now := q.now().UTC()
	for q.items[fmt.Sprintf("APR-%d-%04d", now.Unix(), q.seq)] != nil {
		q.seq++
	}
	it := &Item{
		ID:          fmt.Sprintf("APR-%d-%04d", now.Unix(), q.seq),
		Request:     r,
		Status:      Pending,
		RequestedBy: requestedBy,
		RequestedAt: now,
		ExpiresAt:   now.Add(q.ttl),
	}
	q.items[it.ID] = it
	q.save(it)
	q.trim()
	return *it
}

// trim drops the oldest decided items once the queue is over its limit.
func (q *Queue) trim() {
	if len(q.items) <= q.max {
		return
	}
	var decided []*Item
	for _, it := range q.items {
		if it.Status != Pending {
			decided = append(decided, it)
		}
	}
	sort.Slice(decided, func(i, j int) bool { return decided[i].RequestedAt.Before(decided[j].RequestedAt) })
	for _, it := range decided {
		if len(q.items) <= q.max {
			return
		}
		delete(q.items, it.ID)
	}
}

// List returns every item, newest first. status may be "" for all.
func (q *Queue) List(status string) []Item {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.expire()
	out := make([]Item, 0, len(q.items))
	for _, it := range q.items {
		if status == "" || it.Status == status {
			out = append(out, *it)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].RequestedAt.After(out[j].RequestedAt) })
	return out
}

func (q *Queue) decide(id, by, note, status string) (Item, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.expire()
	it, ok := q.items[id]
	if !ok {
		return Item{}, ErrNotFound
	}
	if it.Status != Pending {
		return *it, ErrNotPending
	}
	if status == Approved && by != "" && by == it.RequestedBy {
		return *it, ErrSelfApproval
	}
	now := q.now().UTC()
	it.Status, it.DecidedBy, it.DecidedAt, it.Note = status, by, &now, note
	q.save(it)
	return *it, nil
}

// Approve marks a pending request approved and returns it for the caller to run.
// The same person who asked cannot approve (when both identities are known).
func (q *Queue) Approve(id, by string) (Item, error) { return q.decide(id, by, "", Approved) }

// Reject marks a pending request rejected. Anyone allowed to decide may reject,
// including the requester (withdrawing their own request).
func (q *Queue) Reject(id, by, note string) (Item, error) { return q.decide(id, by, note, Rejected) }
