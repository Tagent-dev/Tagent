package integrations

import (
	"context"
	"errors"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	apierrors "k8s.io/apimachinery/pkg/api/errors"

	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/secrets"
)

// CredentialResolver reads current credentials for every operation. Kubernetes
// Secrets override environment variables, which keeps existing installations
// compatible while making UI updates effective without a restart.
type CredentialResolver struct{ store *secrets.SecretStore }

func NewCredentialResolver(store *secrets.SecretStore) *CredentialResolver {
	return &CredentialResolver{store: store}
}

var environmentKeys = map[string]map[string]string{
	"slack":     {"webhook_url": "SLACK_WEBHOOK_URL", "bot_token": "SLACK_BOT_TOKEN", "channel": "SLACK_CHANNEL_ID", "base_url": "SLACK_BASE_URL"},
	"teams":     {"webhook_url": "TEAMS_WEBHOOK_URL"},
	"email":     {"host": "SMTP_HOST", "port": "SMTP_PORT", "username": "SMTP_USER", "password": "SMTP_PASSWORD", "from": "SMTP_FROM", "to": "SMTP_TO"},
	"pagerduty": {"routing_key": "PAGERDUTY_INTEGRATION_KEY", "base_url": "PAGERDUTY_BASE_URL"},
	"opsgenie":  {"api_key": "OPSGENIE_API_KEY", "team_id": "OPSGENIE_TEAM_ID", "base_url": "OPSGENIE_BASE_URL"},
	"twilio":    {"account_sid": "TWILIO_ACCOUNT_SID", "auth_token": "TWILIO_AUTH_TOKEN", "from": "TWILIO_FROM_NUMBER", "to": "ALERT_PHONE_NUMBERS", "base_url": "TWILIO_BASE_URL"},
	"webhooks":  {"endpoints": "WEBHOOK_ENDPOINTS", "secret": "WEBHOOK_SECRET"},
	"jira":      {"base_url": "JIRA_BASE_URL", "email": "JIRA_EMAIL", "api_token": "JIRA_API_TOKEN", "project_key": "JIRA_PROJECT_KEY", "issue_type": "JIRA_ISSUE_TYPE"},
	"github":    {"token": "GITHUB_TOKEN", "owner": "GITHUB_OWNER", "repo": "GITHUB_REPO", "base_url": "GITHUB_BASE_URL"},
	"gitlab":    {"token": "GITLAB_TOKEN", "project_id": "GITLAB_PROJECT_ID", "base_url": "GITLAB_BASE_URL"},
}

func (r *CredentialResolver) Credentials(ctx context.Context, id string) (map[string]string, error) {
	out := map[string]string{}
	for key, env := range environmentKeys[id] {
		if value := strings.TrimSpace(os.Getenv(env)); value != "" {
			out[key] = value
		}
	}
	if r.store != nil {
		stored, err := r.store.GetCredentialsContext(ctx, id)
		if err == nil {
			for key, value := range stored {
				if strings.TrimSpace(value) != "" {
					out[key] = value
				}
			}
		} else if !apierrors.IsNotFound(err) {
			return nil, errors.New("credential store unavailable")
		}
	}
	if len(out) == 0 {
		return nil, errors.New("credentials unavailable")
	}
	return out, nil
}

func (r *CredentialResolver) Configured(ctx context.Context, id string) bool {
	values, err := r.Credentials(ctx, id)
	if err != nil {
		return false
	}
	return secrets.ValidateCredentials(id, values) == nil
}

type State struct {
	ID                 string     `json:"id"`
	Name               string     `json:"name"`
	Status             string     `json:"status"` // not_configured | configured | healthy | error
	SetupType          string     `json:"setup_type"`
	Category           string     `json:"category"`
	Capabilities       []string   `json:"capabilities"`
	Health             string     `json:"health"` // unknown | healthy | unhealthy
	Configured         bool       `json:"configured"`
	LastTestAt         *time.Time `json:"last_test_at,omitempty"`
	LastDeliveryAt     *time.Time `json:"last_delivery_at,omitempty"`
	LastDeliveryStatus string     `json:"last_delivery_status,omitempty"`
	LastError          string     `json:"last_error,omitempty"`
}

type observation struct {
	at     time.Time
	err    string
	status string
}

type Service struct {
	registry     *providers.Registry
	resolver     *CredentialResolver
	mu           sync.RWMutex
	observations map[string]observation
	deliveries   map[string]observation
	activity     []Activity
	sequence     uint64
}

func NewService(registry *providers.Registry, resolver *CredentialResolver) *Service {
	return &Service{registry: registry, resolver: resolver, observations: map[string]observation{}, deliveries: map[string]observation{}, activity: []Activity{}}
}

func (s *Service) state(ctx context.Context, id string) *State {
	def, ok := secrets.Definition(id)
	if !ok {
		return nil
	}
	configured := s.resolver.Configured(ctx, id)
	state := &State{ID: id, Name: def.Name, SetupType: def.SetupType, Category: def.Category, Capabilities: def.Capabilities, Configured: configured, Status: "not_configured", Health: "unknown"}
	if configured {
		state.Status = "configured"
	}
	s.mu.RLock()
	seen, observed := s.observations[id]
	delivery, delivered := s.deliveries[id]
	s.mu.RUnlock()
	if observed {
		at := seen.at
		state.LastTestAt = &at
		state.LastError = seen.err
		if seen.err == "" {
			state.Status, state.Health = "healthy", "healthy"
		} else {
			state.Status, state.Health = "error", "unhealthy"
		}
	}
	if delivered {
		at := delivery.at
		state.LastDeliveryAt = &at
		state.LastDeliveryStatus = delivery.status
		if state.LastError == "" && delivery.err != "" {
			state.LastError = delivery.err
		}
	}
	return state
}

func (s *Service) List(ctx context.Context) []State {
	ids := s.registry.IDs()
	out := make([]State, 0, len(ids))
	for _, id := range ids {
		if item := s.state(ctx, id); item != nil {
			out = append(out, *item)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func (s *Service) Test(ctx context.Context, id string) (providers.Result, error) {
	result, err := s.registry.Test(ctx, id)
	obs := observation{at: time.Now().UTC()}
	if err != nil {
		obs.err = err.Error()
	}
	s.mu.Lock()
	s.observations[id] = obs
	s.mu.Unlock()
	status := string(result.Status)
	if err != nil {
		status = "failed"
	}
	s.recordActivity(Activity{Operation: "test", ProviderID: id, Status: status, Source: "user", ExternalID: result.ExternalID, Error: obs.err, CreatedAt: obs.at})
	return result, err
}

func (s *Service) Send(ctx context.Context, id string, message providers.Message) (providers.Result, error) {
	result, err := s.registry.Send(ctx, id, message)
	obs := observation{at: time.Now().UTC(), status: string(result.Status)}
	if err != nil {
		obs.err = err.Error()
		obs.status = "failed"
	}
	s.mu.Lock()
	s.deliveries[id] = obs
	s.mu.Unlock()
	status := obs.status
	s.recordActivity(Activity{Operation: "delivery", ProviderID: id, Status: status, Source: metadataValue(message.Metadata, "source", "api"), IncidentID: metadataValue(message.Metadata, "incident_id", ""), Title: safeActivityTitle(message.Title), ExternalID: result.ExternalID, Delivered: result.Delivered, Error: obs.err, CreatedAt: obs.at})
	return result, err
}

func (s *Service) SendConfigured(ctx context.Context, ids []string, message providers.Message) []Delivery {
	out := make([]Delivery, 0, len(ids))
	for _, id := range ids {
		if !s.resolver.Configured(ctx, id) {
			delivery := Delivery{ProviderID: id, Status: "skipped", Error: "not configured"}
			out = append(out, delivery)
			s.recordActivity(Activity{Operation: "delivery", ProviderID: id, Status: delivery.Status, Source: metadataValue(message.Metadata, "source", "api"), IncidentID: metadataValue(message.Metadata, "incident_id", ""), Title: safeActivityTitle(message.Title), Error: delivery.Error})
			continue
		}
		result, err := s.Send(ctx, id, message)
		d := Delivery{ProviderID: id, Status: string(result.Status), ExternalID: result.ExternalID, Delivered: result.Delivered}
		if err != nil {
			d.Status, d.Error = "failed", err.Error()
		}
		out = append(out, d)
	}
	return out
}

type Delivery struct {
	ProviderID, Status, ExternalID, Error string
	Delivered                             int
}

// Supports and Configured let the escalation workflow validate provider IDs
// without duplicating the registry or credential rules.
func (s *Service) Supports(id string) bool { _, ok := s.registry.Get(id); return ok }
func (s *Service) Configured(ctx context.Context, id string) bool {
	return s.resolver.Configured(ctx, id)
}
