package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/escalation"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/integrations"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/secrets"
	"github.com/tagent-ai/tagent/backend/shared/pkg/events"
)

type NotifyRequest struct {
	Channel  string `json:"channel" binding:"required"` // "slack", "email", "all"
	Title    string `json:"title" binding:"required"`
	Message  string `json:"message" binding:"required"`
	Severity string `json:"severity"` // "critical", "high", "medium", "low"
	Link     string `json:"link"`     // optional URL to incident
}

var (
	slackWebhookURL    string
	smtpHost           string
	smtpPort           string
	smtpUser           string
	smtpPassword       string
	smtpFrom           string
	smtpTo             string
	integrationService *integrations.Service
)

func init() {
	slackWebhookURL = os.Getenv("SLACK_WEBHOOK_URL")
	smtpHost = os.Getenv("SMTP_HOST")
	smtpPort = envOr("SMTP_PORT", "587")
	smtpUser = os.Getenv("SMTP_USER")
	smtpPassword = os.Getenv("SMTP_PASSWORD")
	smtpFrom = envOr("SMTP_FROM", smtpUser)
	smtpTo = os.Getenv("SMTP_TO")
}

func main() {
	port := envOr("PORT", "8085")

	router := gin.Default()

	credentialStore := secrets.InitSecretStore()
	resolver := integrations.NewCredentialResolver(credentialStore)
	registry, err := providers.NewRegistry(&http.Client{Timeout: 12 * time.Second}, resolver)
	if err != nil {
		log.Fatalf("initialize integration providers: %v", err)
	}
	integrationService = integrations.NewService(registry, resolver)
	integrations.RegisterRoutes(router, integrationService)
	secrets.RegisterSecretRoutes(router, credentialStore)

	// ===== Escalation Chain =====
	phoneDelay, _ := strconv.Atoi(envOr("ESCALATION_PHONE_DELAY_MIN", "3"))
	autoFixDelay, _ := strconv.Atoi(envOr("ESCALATION_AUTO_FIX_DELAY_MIN", "10"))

	escConfig := escalation.Config{
		Enabled:          envOr("ESCALATION_ENABLED", "false") == "true",
		PrimaryPhone:     os.Getenv("ALERT_PHONE_NUMBERS"),
		PrimaryEmail:     smtpTo,
		PrimarySlackUser: os.Getenv("ESCALATION_SLACK_USER"),
		SecondaryPhone:   os.Getenv("ESCALATION_SECONDARY_PHONE"),
		SecondaryEmail:   os.Getenv("ESCALATION_SECONDARY_EMAIL"),
		PhoneDelayMin:    phoneDelay,
		AutoFixDelayMin:  autoFixDelay,
		QuietStart:       envOr("ESCALATION_QUIET_START", "22:00"),
		QuietEnd:         envOr("ESCALATION_QUIET_END", "06:00"),
		MinSeverity:      envOr("ESCALATION_MIN_SEVERITY", "high"),
		SlackWebhookURL:  slackWebhookURL,
		TwilioAccountSID: os.Getenv("TWILIO_ACCOUNT_SID"),
		TwilioAuthToken:  os.Getenv("TWILIO_AUTH_TOKEN"),
		TwilioFromNumber: os.Getenv("TWILIO_FROM_NUMBER"),
		SmtpHost:         smtpHost,
		SmtpPort:         smtpPort,
		SmtpUser:         smtpUser,
		SmtpPassword:     smtpPassword,
	}
	workflowStore, workflowStoreErr := escalation.NewKubeStore()
	if workflowStoreErr != nil {
		log.Printf("WARNING: escalation workflow persistence unavailable: %v", workflowStoreErr)
	}
	escEngine := escalation.New(escConfig, integrationService, workflowStore, integrationService)
	go escEngine.RunLoop()
	registerNotificationOverview(router, integrationService, escEngine)

	// Escalation endpoints
	router.GET("/escalation/config", func(c *gin.Context) {
		c.JSON(200, escEngine.GetConfig())
	})

	router.PUT("/escalation/config", func(c *gin.Context) {
		var cfg escalation.Config
		if err := c.ShouldBindJSON(&cfg); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		if err := escEngine.UpdateConfig(cfg); err != nil {
			c.JSON(503, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, gin.H{"status": "updated", "config": escEngine.GetConfig()})
	})

	router.GET("/escalation/workflow", func(c *gin.Context) { c.JSON(200, escEngine.GetWorkflow()) })
	router.PUT("/escalation/workflow", func(c *gin.Context) {
		var doc escalation.WorkflowDocument
		if err := c.ShouldBindJSON(&doc); err != nil {
			c.JSON(400, gin.H{"error": "invalid workflow"})
			return
		}
		saved, err := escEngine.SaveWorkflow(c.Request.Context(), doc)
		if err != nil {
			status := 422
			if strings.Contains(err.Error(), "another user") {
				status = 409
			}
			if strings.Contains(err.Error(), "unavailable") {
				status = 503
			}
			c.JSON(status, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, saved)
	})

	router.POST("/escalation/trigger", func(c *gin.Context) {
		var req struct {
			IncidentID string `json:"incident_id" binding:"required"`
			Title      string `json:"title" binding:"required"`
			Severity   string `json:"severity" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		esc := escEngine.Trigger(req.IncidentID, req.Title, req.Severity)
		if esc == nil {
			c.JSON(200, gin.H{"status": "skipped", "message": "Escalation not triggered (disabled or severity below threshold)"})
			return
		}
		c.JSON(200, gin.H{"status": "triggered", "escalation": esc})
	})

	router.POST("/escalation/acknowledge", func(c *gin.Context) {
		var req struct {
			IncidentID string `json:"incident_id" binding:"required"`
			By         string `json:"by" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		ok := escEngine.Acknowledge(req.IncidentID, req.By)
		if !ok {
			c.JSON(404, gin.H{"error": "no active escalation for this incident"})
			return
		}
		c.JSON(200, gin.H{"status": "acknowledged", "incident_id": req.IncidentID, "by": req.By})
	})

	router.GET("/escalation/active", func(c *gin.Context) {
		active := escEngine.GetActive()
		c.JSON(200, gin.H{"escalations": active, "total": len(active)})
	})

	router.GET("/escalation/history", func(c *gin.Context) {
		history := escEngine.GetHistory()
		c.JSON(200, gin.H{"escalations": history, "total": len(history)})
	})
	router.POST("/escalation/pause", func(c *gin.Context) { escEngine.Pause(); c.JSON(200, gin.H{"status": "paused"}) })
	router.POST("/escalation/resume", func(c *gin.Context) { escEngine.Resume(); c.JSON(200, gin.H{"status": "running"}) })

	router.GET("/health", func(c *gin.Context) {
		items := integrationService.List(c.Request.Context())
		configured, healthy := 0, 0
		for _, item := range items {
			if item.Configured {
				configured++
			}
			if item.Health == "healthy" {
				healthy++
			}
		}
		c.JSON(200, gin.H{"status": "healthy", "service": "tagent-notification", "configured_integrations": configured, "verified_healthy": healthy})
	})

	// Prometheus metrics
	router.GET("/metrics", gin.WrapH(promhttp.Handler()))

	router.POST("/notify", handleNotify)

	for _, providerID := range []string{"slack", "email"} {
		id := providerID
		router.POST("/test/"+id, func(c *gin.Context) {
			result, err := integrationService.Test(c.Request.Context(), id)
			if err != nil {
				c.JSON(502, gin.H{"status": "failed", "error": err.Error()})
				return
			}
			c.JSON(200, result)
		})
	}

	// Recent events from Kafka (for UI event feed)
	var recentEvents []gin.H
	var recentMu sync.RWMutex

	// Store recent events from Kafka consumers
	addRecentEvent := func(eventType, source, title, detail, severity string) {
		recentMu.Lock()
		defer recentMu.Unlock()
		recentEvents = append([]gin.H{{
			"type":      eventType,
			"source":    source,
			"title":     title,
			"detail":    detail,
			"severity":  severity,
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}}, recentEvents...)
		if len(recentEvents) > 100 {
			recentEvents = recentEvents[:100]
		}
	}

	router.GET("/events/recent", func(c *gin.Context) {
		recentMu.RLock()
		defer recentMu.RUnlock()
		events := recentEvents
		if events == nil {
			events = []gin.H{}
		}
		c.JSON(200, gin.H{"events": events, "total": len(events)})
	})

	log.Printf("Tagent Notification Service starting on port %s", port)
	log.Printf("  Integration providers: %d", len(registry.IDs()))

	// ===== Kafka Consumer: auto-notify + auto-escalate on incident events =====
	go func() {
		consumer := events.NewConsumer(events.TopicIncidentDetected, "notification-service")
		defer consumer.Close()

		consumer.Consume(context.Background(), func(ctx context.Context, event events.Event) error {
			// Parse incident payload
			payloadBytes, _ := json.Marshal(event.Payload)
			var inc events.IncidentEvent
			json.Unmarshal(payloadBytes, &inc)

			log.Printf("[kafka] Received incident event: %s — %s (%s)", inc.IncidentID, inc.Title, inc.Severity)

			title := fmt.Sprintf("[%s] %s", inc.Severity, inc.Title)
			body := fmt.Sprintf("Incident %s detected.\nService: %s/%s\nRoot Cause: %s", inc.IncidentID, inc.Namespace, inc.Service, inc.RootCause)
			deliveries := integrationService.SendConfigured(ctx, allProviderIDs(), providers.Message{Title: title, Body: body, Severity: inc.Severity, DedupKey: inc.IncidentID, Metadata: map[string]string{"source": "tagent", "incident_id": inc.IncidentID}})
			for _, delivery := range deliveries {
				addRecentEvent("integration.delivery", delivery.ProviderID, title, delivery.Status, inc.Severity)
			}

			// Auto-trigger escalation for high/critical
			if inc.Severity == "critical" || inc.Severity == "high" {
				escEngine.Trigger(inc.IncidentID, inc.Title, inc.Severity)
			}

			return nil
		})
	}()

	// Also consume remediation events for audit notifications
	go func() {
		consumer := events.NewConsumer(events.TopicRemediationCompleted, "notification-remediation")
		defer consumer.Close()

		consumer.Consume(context.Background(), func(ctx context.Context, event events.Event) error {
			payloadBytes, _ := json.Marshal(event.Payload)
			var rem events.RemediationEvent
			json.Unmarshal(payloadBytes, &rem)

			log.Printf("[kafka] Received remediation event: %s on %s — %s", rem.Action, rem.Target, rem.Status)

			// Notify about completed remediations
			if rem.Status == "success" && !rem.DryRun {
				title := fmt.Sprintf("Remediation: %s on %s", rem.Action, rem.Target)
				deliveries := integrationService.SendConfigured(ctx, []string{"slack", "teams", "email", "webhooks"}, providers.Message{Title: title, Body: rem.Message, Severity: "low", DedupKey: rem.Action + ":" + rem.Target})
				for _, delivery := range deliveries {
					addRecentEvent("integration.delivery", delivery.ProviderID, title, delivery.Status, "info")
				}
			}

			return nil
		})
	}()

	if err := router.Run(":" + port); err != nil {
		log.Fatalf("Failed to start: %v", err)
	}
}

func allProviderIDs() []string {
	// Twilio stays in the delayed escalation path. It is not an immediate fan-out channel.
	return []string{"slack", "teams", "email", "pagerduty", "opsgenie", "webhooks", "jira", "github", "gitlab"}
}

func handleNotify(c *gin.Context) {
	var req NotifyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	ids := []string{req.Channel}
	if req.Channel == "all" {
		ids = allProviderIDs()
	}
	known := false
	for _, id := range allProviderIDs() {
		if id == req.Channel || req.Channel == "all" {
			known = true
			break
		}
	}
	if !known {
		c.JSON(400, gin.H{"error": "unknown channel"})
		return
	}
	results := integrationService.SendConfigured(c.Request.Context(), ids, providers.Message{Title: req.Title, Body: req.Message, Severity: req.Severity})
	c.JSON(200, gin.H{"results": results})
}

// ===== Helpers =====

func severityEmoji(s string) string {
	switch s {
	case "critical":
		return "🔴"
	case "high":
		return "🟠"
	case "medium":
		return "🟡"
	default:
		return "🔵"
	}
}

func now() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
