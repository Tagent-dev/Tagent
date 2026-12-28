package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/tagent-ai/tagent/backend/services/remediation/internal/approvals"
)

// approvalStore saves the approval queue to the approval_requests table.
// It implements approvals.Persister.
type approvalStore struct{ s *Store }

func (a approvalStore) Save(ctx context.Context, it approvals.Item) error {
	req, err := json.Marshal(it.Request)
	if err != nil {
		return err
	}
	_, err = a.s.db.ExecContext(ctx, `
INSERT INTO approval_requests (id, status, request, requested_by, requested_at, expires_at, decided_by, decided_at, note)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (id) DO UPDATE SET
	status = EXCLUDED.status, decided_by = EXCLUDED.decided_by,
	decided_at = EXCLUDED.decided_at, note = EXCLUDED.note`,
		it.ID, it.Status, req, it.RequestedBy, it.RequestedAt, it.ExpiresAt, it.DecidedBy, it.DecidedAt, it.Note)
	return err
}

func (a approvalStore) Load(ctx context.Context) ([]approvals.Item, error) {
	rows, err := a.s.db.QueryContext(ctx, `
SELECT id, status, request, requested_by, requested_at, expires_at, decided_by, decided_at, note
FROM approval_requests ORDER BY requested_at DESC LIMIT 500`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []approvals.Item
	for rows.Next() {
		var it approvals.Item
		var req []byte
		if err := rows.Scan(&it.ID, &it.Status, &req, &it.RequestedBy, &it.RequestedAt, &it.ExpiresAt, &it.DecidedBy, &it.DecidedAt, &it.Note); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(req, &it.Request); err != nil {
			return nil, fmt.Errorf("approval %s: %w", it.ID, err)
		}
		out = append(out, it)
	}
	return out, rows.Err()
}
