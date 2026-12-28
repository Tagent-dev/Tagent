package main

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/escalation"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/integrations"
)

type workflowStage struct {
	Level              int    `json:"level"`
	Key                string `json:"key"`
	Label              string `json:"label"`
	Kind               string `json:"kind"`
	ProviderID         string `json:"provider_id,omitempty"`
	WaitSeconds        int    `json:"wait_seconds"`
	DelaySeconds       int    `json:"delay_seconds"`
	TargetMode         string `json:"target_mode"`
	TargetKind         string `json:"target_kind"`
	TargetConfigured   bool   `json:"target_configured"`
	ProviderConfigured bool   `json:"provider_configured"`
	Enabled            bool   `json:"enabled"`
}

func targetReady(cfg escalation.Config, mode string) bool {
	switch mode {
	case escalation.TargetPrimaryEmail:
		return cfg.PrimaryEmail != ""
	case escalation.TargetSecondaryEmail:
		return cfg.SecondaryEmail != ""
	case escalation.TargetPrimaryPhone:
		return cfg.PrimaryPhone != ""
	case escalation.TargetSecondaryPhone:
		return cfg.SecondaryPhone != ""
	}
	return true
}
func targetLabel(mode string) string {
	switch mode {
	case escalation.TargetPrimaryEmail:
		return "primary email"
	case escalation.TargetSecondaryEmail:
		return "backup email"
	case escalation.TargetPrimaryPhone:
		return "primary phone"
	case escalation.TargetSecondaryPhone:
		return "backup phone"
	}
	return "provider default"
}
func policyWorkflow(doc escalation.WorkflowDocument, configured map[string]bool) []workflowStage {
	out := []workflowStage{}
	cumulative := 0
	level := 0
	for _, s := range doc.Stages {
		if s.Enabled {
			cumulative += s.WaitSeconds
			level++
		}
		providerReady := s.Kind == escalation.StageManualReview || configured[s.ProviderID]
		out = append(out, workflowStage{Level: level, Key: s.ID, Label: s.Label, Kind: s.Kind, ProviderID: s.ProviderID, WaitSeconds: s.WaitSeconds, DelaySeconds: cumulative, TargetMode: s.TargetMode, TargetKind: targetLabel(s.TargetMode), TargetConfigured: targetReady(doc.Policy, s.TargetMode), ProviderConfigured: providerReady, Enabled: doc.Policy.Enabled && s.Enabled})
	}
	return out
}

func registerNotificationOverview(router *gin.Engine, service *integrations.Service, engine *escalation.Engine) {
	router.GET("/notification/overview", func(c *gin.Context) {
		providers := service.List(c.Request.Context())
		configured := map[string]bool{}
		healthy, untested, failed := 0, 0, 0
		for _, p := range providers {
			configured[p.ID] = p.Configured
			if p.Configured {
				switch p.Status {
				case "healthy":
					healthy++
				case "error":
					failed++
				default:
					untested++
				}
			}
		}
		active, history := engine.GetActive(), engine.GetHistory()
		doc := engine.GetWorkflow()
		activity := service.Activity(200)
		cutoff := time.Now().UTC().Add(-24 * time.Hour)
		activity24h, success24h, failed24h, warning24h := 0, 0, 0, 0
		for _, item := range activity {
			if !item.CreatedAt.Before(cutoff) {
				activity24h++
				switch item.Status {
				case "succeeded":
					success24h++
				case "failed":
					failed24h++
				default:
					warning24h++
				}
			}
		}
		c.JSON(http.StatusOK, gin.H{"as_of": time.Now().UTC(), "paused": engine.IsPaused(), "policy": doc.Policy, "workflow_document": doc, "workflow": policyWorkflow(doc, configured), "summary": gin.H{"providers_total": len(providers), "configured": countConfigured(providers), "healthy": healthy, "untested": untested, "error": failed, "active_escalations": len(active), "history_total": len(history), "activity_24h": activity24h, "success_24h": success24h, "failed_24h": failed24h, "warning_24h": warning24h}, "providers": providers, "active": active, "history": history, "activity": activity[:minInt(len(activity), 20)]})
	})
	router.GET("/integrations/activity", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"activity": service.Activity(50)}) })
}
func countConfigured(items []integrations.State) int {
	n := 0
	for _, i := range items {
		if i.Configured {
			n++
		}
	}
	return n
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
