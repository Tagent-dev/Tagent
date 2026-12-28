package approvals

import (
	"context"
	"log"
	"time"
)

// Persister stores queue items so pending requests survive a restart.
// It is optional: without one the queue is memory-only.
type Persister interface {
	// Save inserts or updates one item.
	Save(ctx context.Context, it Item) error
	// Load returns every stored item.
	Load(ctx context.Context) ([]Item, error)
}

const persistTimeout = 3 * time.Second

// SetPersister attaches a store and loads what it holds. Requests that expired
// while the service was down are marked expired. A failed load is logged and the
// queue starts empty rather than blocking startup.
func (q *Queue) SetPersister(p Persister) {
	ctx, cancel := context.WithTimeout(context.Background(), persistTimeout)
	defer cancel()
	items, err := p.Load(ctx)
	if err != nil {
		log.Printf("approvals: could not load saved requests: %v", err)
	}

	q.mu.Lock()
	defer q.mu.Unlock()
	q.store = p
	for i := range items {
		it := items[i]
		q.items[it.ID] = &it
	}
	q.expire()
	q.trim()
}

// save writes one item. Failures are logged: a database problem must not block
// an approval that has already been decided in memory. Callers hold q.mu.
func (q *Queue) save(it *Item) {
	if q.store == nil || it == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), persistTimeout)
	defer cancel()
	if err := q.store.Save(ctx, *it); err != nil {
		log.Printf("approvals: could not save %s: %v", it.ID, err)
	}
}
