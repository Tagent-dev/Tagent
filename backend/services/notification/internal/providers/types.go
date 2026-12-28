// Package providers implements outbound notification provider clients.
package providers

import (
	"context"
	"fmt"
	"net/http"
	"sort"
	"strings"
)

// Status describes the outcome of a provider operation.
type Status string

const (
	StatusSucceeded Status = "succeeded"
	StatusFailed    Status = "failed"
)

// Message is the provider-neutral notification payload.
type Message struct {
	Title    string            `json:"title"`
	Body     string            `json:"body"`
	Severity string            `json:"severity,omitempty"`
	DedupKey string            `json:"dedup_key,omitempty"`
	To       []string          `json:"to,omitempty"`
	Metadata map[string]string `json:"metadata,omitempty"`
}

// Result is the provider-neutral delivery result.
type Result struct {
	ProviderID string `json:"provider_id"`
	Status     Status `json:"status"`
	ExternalID string `json:"external_id,omitempty"`
	Delivered  int    `json:"delivered,omitempty"`
}

// CredentialSource returns current credentials for a provider. Implementations
// should return a fresh map so callers can safely discard it after each call.
type CredentialSource interface {
	Credentials(ctx context.Context, providerID string) (map[string]string, error)
}

// Provider is implemented by every notification integration.
type Provider interface {
	ID() string
	Name() string
	Test(ctx context.Context) (Result, error)
	Send(ctx context.Context, message Message) (Result, error)
}

// StaticCredentialSource is useful for configuration-backed deployments and tests.
type StaticCredentialSource map[string]map[string]string

func (s StaticCredentialSource) Credentials(_ context.Context, id string) (map[string]string, error) {
	values, ok := s[id]
	if !ok {
		return nil, fmt.Errorf("credentials for provider %q are unavailable", id)
	}
	copyValues := make(map[string]string, len(values))
	for key, value := range values {
		copyValues[key] = value
	}
	return copyValues, nil
}

// Registry owns exactly one client for each supported provider ID.
type Registry struct {
	providers map[string]Provider
}

// NewRegistry creates a registry using the injected HTTP client and credential source.
func NewRegistry(client *http.Client, source CredentialSource) (*Registry, error) {
	if client == nil {
		return nil, fmt.Errorf("http client is required")
	}
	if source == nil {
		return nil, fmt.Errorf("credential source is required")
	}
	base := providerBase{client: client, source: source}
	items := []Provider{
		&slackProvider{providerBase: base}, &teamsProvider{providerBase: base},
		&emailProvider{source: source}, &pagerDutyProvider{providerBase: base},
		&opsgenieProvider{providerBase: base}, &twilioProvider{providerBase: base},
		&webhooksProvider{providerBase: base}, &jiraProvider{providerBase: base},
		&githubProvider{providerBase: base}, &gitlabProvider{providerBase: base},
	}
	registry := &Registry{providers: make(map[string]Provider, len(items))}
	for _, item := range items {
		registry.providers[item.ID()] = item
	}
	return registry, nil
}

func (r *Registry) Get(id string) (Provider, bool) {
	provider, ok := r.providers[strings.ToLower(strings.TrimSpace(id))]
	return provider, ok
}

func (r *Registry) IDs() []string {
	ids := make([]string, 0, len(r.providers))
	for id := range r.providers {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

func (r *Registry) Test(ctx context.Context, id string) (Result, error) {
	provider, ok := r.Get(id)
	if !ok {
		return Result{ProviderID: id, Status: StatusFailed}, fmt.Errorf("unknown provider %q", id)
	}
	return provider.Test(ctx)
}

func (r *Registry) Send(ctx context.Context, id string, message Message) (Result, error) {
	provider, ok := r.Get(id)
	if !ok {
		return Result{ProviderID: id, Status: StatusFailed}, fmt.Errorf("unknown provider %q", id)
	}
	return provider.Send(ctx, message)
}
