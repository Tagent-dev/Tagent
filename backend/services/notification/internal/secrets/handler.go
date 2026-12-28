package secrets

import (
	"fmt"
	"log"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
)

// IntegrationConfig defines the credentials accepted for one provider. Keys
// match the provider package. Secret values are never returned by any route.
var IntegrationConfigs = map[string]IntegrationDef{
	"slack": def("slack", "Slack", "Webhook or bot token",
		field("webhook_url", "Webhook URL", "https://hooks.slack.com/services/...", false, true),
		field("bot_token", "Bot token", "xoxb-...", false, true),
		field("channel", "Channel ID", "C01234567", false, false),
		field("base_url", "Slack API base URL", "https://slack.com/api", false, false)),
	"teams": def("teams", "Microsoft Teams", "Incoming webhook",
		field("webhook_url", "Incoming webhook URL", "https://...", true, true)),
	"email": def("email", "Email", "SMTP with STARTTLS",
		field("host", "SMTP host", "smtp.example.com", true, false),
		field("port", "SMTP port", "587", true, false),
		field("username", "SMTP username", "alerts@example.com", true, false),
		field("password", "SMTP password / app password", "Enter a new password", true, true),
		field("from", "From address", "alerts@example.com", false, false),
		field("to", "Recipients (comma-separated)", "oncall@example.com", true, false)),
	"pagerduty": def("pagerduty", "PagerDuty", "Events API v2",
		field("routing_key", "Integration / routing key", "PagerDuty Events API key", true, true),
		field("base_url", "Events API base URL", "https://events.pagerduty.com", false, false)),
	"opsgenie": def("opsgenie", "Opsgenie", "Alert API",
		field("api_key", "API key", "Opsgenie API key", true, true),
		field("team_id", "Team ID", "Optional team UUID", false, false),
		field("base_url", "API base URL", "https://api.opsgenie.com", false, false)),
	"twilio": def("twilio", "Twilio", "SMS",
		field("account_sid", "Account SID", "AC...", true, false),
		field("auth_token", "Auth token", "Enter a new token", true, true),
		field("from", "From number", "+15551234567", true, false),
		field("to", "Alert numbers (comma-separated)", "+15559876543", true, false),
		field("base_url", "API base URL", "https://api.twilio.com", false, false)),
	"webhooks": def("webhooks", "Webhooks", "Signed HTTPS webhooks",
		field("endpoints", "Endpoint URLs (comma-separated)", "https://example.com/hooks/tagent", true, false),
		field("secret", "HMAC signing secret", "Enter a signing secret", true, true)),
	"jira": def("jira", "Jira", "Create issues",
		field("base_url", "Jira base URL", "https://org.atlassian.net", true, false),
		field("email", "Jira email", "you@example.com", true, false),
		field("api_token", "API token", "Enter a new token", true, true),
		field("project_key", "Project key", "OPS", true, false),
		field("issue_type", "Issue type", "Task", false, false)),
	"github": def("github", "GitHub", "Create repository issues",
		field("token", "Personal access token", "github_pat_...", true, true),
		field("owner", "Organization / owner", "your-org", true, false),
		field("repo", "Repository", "infrastructure", true, false),
		field("base_url", "API base URL", "https://api.github.com", false, false)),
	"gitlab": def("gitlab", "GitLab", "Create project issues",
		field("token", "Personal access token", "glpat-...", true, true),
		field("project_id", "Project ID or path", "group/project", true, false),
		field("base_url", "GitLab base URL", "https://gitlab.com", false, false)),
}

type IntegrationDef struct {
	ID           string     `json:"id"`
	Name         string     `json:"name"`
	SetupType    string     `json:"setup_type"`
	Category     string     `json:"category"`
	Capabilities []string   `json:"capabilities"`
	Fields       []FieldDef `json:"fields"`
}

type FieldDef struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder"`
	Required    bool   `json:"required"`
	Secret      bool   `json:"secret"`
}

func def(id, name, setup string, fields ...FieldDef) IntegrationDef {
	category := map[string]string{
		"slack": "chat", "teams": "chat", "email": "email", "pagerduty": "paging", "opsgenie": "paging",
		"twilio": "phone", "webhooks": "webhook", "jira": "ticketing", "github": "ticketing", "gitlab": "ticketing",
	}[id]
	capabilities := []string{"test", "send"}
	if id == "pagerduty" || id == "opsgenie" {
		capabilities = append(capabilities, "resolve_test")
	}
	return IntegrationDef{ID: id, Name: name, SetupType: setup, Category: category, Capabilities: capabilities, Fields: fields}
}
func field(key, label, placeholder string, required, secret bool) FieldDef {
	return FieldDef{Key: key, Label: label, Placeholder: placeholder, Required: required, Secret: secret}
}

func Definition(id string) (IntegrationDef, bool) { d, ok := IntegrationConfigs[id]; return d, ok }
func Definitions() []IntegrationDef {
	ids := make([]string, 0, len(IntegrationConfigs))
	for id := range IntegrationConfigs {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	out := make([]IntegrationDef, 0, len(ids))
	for _, id := range ids {
		out = append(out, IntegrationConfigs[id])
	}
	return out
}

// ValidateCredentials validates the merged current+submitted values.
func ValidateCredentials(id string, values map[string]string) error {
	def, ok := IntegrationConfigs[id]
	if !ok {
		return fmt.Errorf("unknown integration")
	}
	for _, f := range def.Fields {
		if f.Required && strings.TrimSpace(values[f.Key]) == "" {
			return fmt.Errorf("%s is required", f.Label)
		}
	}
	if id == "slack" {
		webhook, bot := strings.TrimSpace(values["webhook_url"]), strings.TrimSpace(values["bot_token"])
		if webhook == "" && bot == "" {
			return fmt.Errorf("a webhook URL or bot token is required")
		}
		if bot != "" && strings.TrimSpace(values["channel"]) == "" {
			return fmt.Errorf("Channel ID is required with a bot token")
		}
	}
	return nil
}

func allowedUpdates(def IntegrationDef, body map[string]string) (map[string]string, error) {
	allowed := map[string]bool{}
	for _, f := range def.Fields {
		allowed[f.Key] = true
	}
	out := map[string]string{}
	for key, value := range body {
		if !allowed[key] {
			return nil, fmt.Errorf("field %q is not allowed", key)
		}
		if strings.Contains(value, "••") {
			return nil, fmt.Errorf("masked values cannot be saved")
		}
		out[key] = strings.TrimSpace(value)
	}
	return out, nil
}

// RegisterSecretRoutes adds safe credential-management endpoints.
func RegisterSecretRoutes(router *gin.Engine, store *SecretStore) {
	g := router.Group("/integrations/config")
	g.GET("/:id", func(c *gin.Context) {
		def, ok := IntegrationConfigs[c.Param("id")]
		if !ok {
			c.JSON(404, gin.H{"error": "unknown integration"})
			return
		}
		states := map[string]FieldState{}
		configured := false
		if store != nil {
			states = store.GetFieldStates(def.ID, def.Fields)
			configured = store.HasCredentials(def.ID)
		}
		c.JSON(200, gin.H{"integration": def, "fields": states, "configured": configured, "storage_available": store != nil})
	})
	g.POST("/:id", func(c *gin.Context) {
		def, ok := IntegrationConfigs[c.Param("id")]
		if !ok {
			c.JSON(404, gin.H{"error": "unknown integration"})
			return
		}
		if store == nil {
			c.JSON(503, gin.H{"error": "Kubernetes credential store is unavailable"})
			return
		}
		var body map[string]string
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(400, gin.H{"error": "invalid request body"})
			return
		}
		updates, err := allowedUpdates(def, body)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		merged, err := store.GetCredentials(def.ID)
		if err != nil {
			merged = map[string]string{}
		}
		for key, value := range updates {
			if value != "" {
				merged[key] = value
			}
		}
		if err := ValidateCredentials(def.ID, merged); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		if err := store.SaveCredentials(def.ID, updates); err != nil {
			log.Printf("integration config save failed for %s: %v", def.ID, err)
			c.JSON(500, gin.H{"error": "failed to save credentials"})
			return
		}
		log.Printf("AUDIT: credentials updated for integration %s", def.ID)
		c.JSON(200, gin.H{"status": "saved", "integration": def.ID, "message": "Credentials saved. Test the connection before relying on it."})
	})
	g.DELETE("/:id", func(c *gin.Context) {
		if _, ok := IntegrationConfigs[c.Param("id")]; !ok {
			c.JSON(404, gin.H{"error": "unknown integration"})
			return
		}
		if store == nil {
			c.JSON(503, gin.H{"error": "Kubernetes credential store is unavailable"})
			return
		}
		if err := store.DeleteCredentials(c.Param("id")); err != nil {
			c.JSON(500, gin.H{"error": "failed to delete credentials"})
			return
		}
		log.Printf("AUDIT: credentials deleted for integration %s", c.Param("id"))
		c.JSON(200, gin.H{"status": "deleted", "integration": c.Param("id")})
	})
	g.GET("", func(c *gin.Context) {
		defs := Definitions()
		items := make([]gin.H, 0, len(defs))
		for _, def := range defs {
			configured := store != nil && store.HasCredentials(def.ID)
			items = append(items, gin.H{"id": def.ID, "name": def.Name, "setup_type": def.SetupType, "fields": len(def.Fields), "configured": configured})
		}
		c.JSON(200, gin.H{"integrations": items, "storage_available": store != nil})
	})
}

func InitSecretStore() *SecretStore {
	store, err := NewSecretStore()
	if err != nil {
		log.Printf("WARNING: Kubernetes integration credential store unavailable: %v", err)
		return nil
	}
	log.Printf("Kubernetes integration credential store initialized")
	return store
}
