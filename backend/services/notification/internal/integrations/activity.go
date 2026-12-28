package integrations

import (
	"fmt"
	"strings"
	"time"
)

// Activity is sanitized operational metadata. It never contains credentials,
// recipients, endpoint URLs, request bodies, or raw provider responses.
type Activity struct {
	ID         string    `json:"id"`
	Operation  string    `json:"operation"`
	ProviderID string    `json:"provider_id"`
	Status     string    `json:"status"`
	Source     string    `json:"source"`
	IncidentID string    `json:"incident_id,omitempty"`
	Title      string    `json:"title,omitempty"`
	ExternalID string    `json:"external_id,omitempty"`
	Delivered  int       `json:"delivered_count,omitempty"`
	Error      string    `json:"error,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
}

func safeActivityTitle(title string) string {
	title = strings.TrimSpace(title)
	if len(title) > 160 {
		return title[:160] + "..."
	}
	return title
}

func metadataValue(values map[string]string, key, fallback string) string {
	if values != nil && values[key] != "" {
		return values[key]
	}
	return fallback
}

func (s *Service) recordActivity(a Activity) {
	s.mu.Lock()
	defer s.mu.Unlock()
	a.Title = safeActivityTitle(a.Title)
	s.sequence++
	a.ID = fmt.Sprintf("ACT-%06d", s.sequence)
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	s.activity = append([]Activity{a}, s.activity...)
	if len(s.activity) > 200 {
		s.activity = s.activity[:200]
	}
}

func (s *Service) Activity(limit int) []Activity {
	if limit <= 0 || limit > 200 {
		limit = 20
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if limit > len(s.activity) {
		limit = len(s.activity)
	}
	out := make([]Activity, limit)
	copy(out, s.activity[:limit])
	return out
}
