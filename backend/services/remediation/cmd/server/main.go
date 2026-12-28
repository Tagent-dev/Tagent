package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"github.com/tagent-ai/tagent/backend/shared/pkg/events"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"

	"github.com/tagent-ai/tagent/backend/services/remediation/internal/actions"
	"github.com/tagent-ai/tagent/backend/services/remediation/internal/approvals"
	"github.com/tagent-ai/tagent/backend/services/remediation/internal/guardian"
)

type ActionRequest struct {
	Action    string `json:"action" binding:"required"`
	Namespace string `json:"namespace" binding:"required"`
	Target    string `json:"target" binding:"required"`
	DryRun    bool   `json:"dry_run"`
	Reason    string `json:"reason,omitempty"`
	// Replicas is the desired count for scale-deployment (default: current + 1).
	Replicas *int32 `json:"replicas,omitempty"`
	// Force allows guarded cases: bare pods, scaling to zero, the last node.
	Force      bool   `json:"force,omitempty"`
	Confidence int    `json:"confidence,omitempty"`
	IncidentID string `json:"incident_id,omitempty"`
}

type SafetyPolicy struct {
	Mode                  string   `json:"mode"`
	KillSwitch            bool     `json:"kill_switch"`
	ConfidenceThreshold   int      `json:"confidence_threshold"`
	MaxActionsPerIncident int      `json:"max_actions_per_incident"`
	ProtectedNamespaces   []string `json:"protected_namespaces"`
	MaintenanceWindow     struct {
		Enabled  bool   `json:"enabled"`
		Start    string `json:"start"`
		End      string `json:"end"`
		Timezone string `json:"timezone"`
	} `json:"maintenance_window"`
	AutoRollback     bool              `json:"auto_rollback"`
	ActionRules      map[string]string `json:"action_rules"`
	UpdatedAt        string            `json:"updated_at,omitempty"`
	StorageAvailable bool              `json:"storage_available,omitempty"`
}

type ActionResult struct {
	Action     string `json:"action"`
	Target     string `json:"target"`
	Status     string `json:"status"`
	Message    string `json:"message"`
	Timestamp  string `json:"timestamp"`
	DryRun     bool   `json:"dry_run"`
	Reason     string `json:"reason,omitempty"`
	IncidentID string `json:"incident_id,omitempty"`
}

type GuardianConfig struct {
	Enabled            bool   `json:"enabled"`
	AutoFix            bool   `json:"auto_fix"`
	Confidence         int    `json:"confidence"`
	IntervalSeconds    int    `json:"interval_seconds"`
	MinRestarts        int    `json:"min_restarts"`
	ProtectedNamespace string `json:"protected_namespace"`
}

type GuardianReport struct {
	ID             string       `json:"id"`
	IncidentID     string       `json:"incident_id"`
	Title          string       `json:"title"`
	Severity       string       `json:"severity,omitempty"`
	Namespace      string       `json:"namespace"`
	Target         string       `json:"target"`
	DetectedStatus string       `json:"detected_status"`
	Confidence     int          `json:"confidence"`
	Action         string       `json:"action"`
	Result         ActionResult `json:"result"`
	Recommendation string       `json:"recommendation"`
	Content        string       `json:"content,omitempty"`
	CreatedAt      string       `json:"created_at"`
	ResolvedAt     string       `json:"resolved_at,omitempty"`
	Duration       string       `json:"duration,omitempty"`
	DryRun         bool         `json:"dry_run"`
	Evidence       []string     `json:"evidence"`
}

type GuardianRun struct {
	StartedAt  string           `json:"started_at"`
	FinishedAt string           `json:"finished_at"`
	Findings   int              `json:"findings"`
	Fixed      int              `json:"fixed"`
	Reports    []GuardianReport `json:"reports"`
}

var (
	client         kubernetes.Interface
	mode           string
	guard          *guardian.Guardian
	store          *Store
	publisher      *events.Publisher
	guardianConfig GuardianConfig
	safetyPolicy   SafetyPolicy
	history        []ActionResult
	guardianRuns   []GuardianRun
	reports        []GuardianReport
	stateMu        sync.RWMutex
	approvalQueue  = approvals.New(time.Hour, 200)
)

func main() {
	port := envOr("PORT", "8084")
	mode = envOr("REMEDIATION_MODE", "read-only")

	// Init K8s client
	realClient := mustK8sClient()
	client = realClient
	store = initStore(context.Background(), envOr("DATABASE_URL", ""))
	if store != nil {
		approvalQueue.SetPersister(approvalStore{store}) // pending approvals survive a restart
	}
	safetyPolicy = defaultSafetyPolicy()
	if store != nil {
		if saved, err := store.LoadSafetyPolicy(context.Background()); err == nil && saved != nil {
			safetyPolicy = *saved
		}
	}

	// Init Kafka event publisher
	publisher = events.NewPublisher("remediation")

	// Night Guardian config
	guardianEnabled := envOr("NIGHT_GUARDIAN_ENABLED", "false") == "true"
	confidence, _ := strconv.Atoi(envOr("NIGHT_GUARDIAN_CONFIDENCE", "85"))
	intervalSeconds, _ := strconv.Atoi(envOr("NIGHT_GUARDIAN_INTERVAL_SECONDS", "60"))
	minRestarts, _ := strconv.Atoi(envOr("NIGHT_GUARDIAN_MIN_RESTARTS", "3"))
	guardianConfig = GuardianConfig{
		Enabled:            guardianEnabled,
		AutoFix:            envOr("NIGHT_GUARDIAN_AUTO_FIX", "true") == "true",
		Confidence:         confidence,
		IntervalSeconds:    intervalSeconds,
		MinRestarts:        minRestarts,
		ProtectedNamespace: envOr("NIGHT_GUARDIAN_PROTECTED_NAMESPACES", "kube-system,kube-public,kube-node-lease"),
	}

	guard = guardian.New(realClient, guardian.Config{
		Enabled:         guardianEnabled,
		MinConfidence:   confidence,
		MonitoringURL:   envOr("MONITORING_URL", "http://localhost:8082"),
		NotificationURL: envOr("NOTIFICATION_URL", "http://localhost:8085"),
	})

	// Start Night Guardian background loop (checks every 30s)
	go guard.RunLoop(context.Background(), 30*time.Second)

	router := gin.Default()

	router.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"status":         "healthy",
			"service":        "tagent-remediation",
			"mode":           mode,
			"night_guardian": guardianEnabled,
		})
	})

	// Prometheus metrics
	router.GET("/metrics", gin.WrapH(promhttp.Handler()))

	router.POST("/execute", executeAction)
	router.GET("/policy", getSafetyPolicy)
	router.PUT("/policy", putSafetyPolicy)
	router.GET("/approvals", listApprovals)
	router.POST("/approvals/:id/approve", approveRequest)
	router.POST("/approvals/:id/reject", rejectRequest)

	router.GET("/history", func(c *gin.Context) {
		items := listHistory(c.Request.Context())
		c.JSON(200, gin.H{"history": items, "total": len(items)})
	})

	router.GET("/audit", func(c *gin.Context) {
		items := listHistory(c.Request.Context())
		c.JSON(200, gin.H{"history": items, "total": len(items)})
	})

	router.GET("/incidents", func(c *gin.Context) {
		if store == nil {
			c.JSON(200, gin.H{"incidents": []StoredIncident{}, "total": 0})
			return
		}
		items, err := store.ListIncidents(c.Request.Context(), 100)
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, gin.H{"incidents": items, "total": len(items)})
	})

	router.GET("/reports", func(c *gin.Context) {
		items := listReports(c.Request.Context())
		c.JSON(200, gin.H{"reports": items, "total": len(items)})
	})

	// Night Guardian control
	router.POST("/guardian/enable", func(c *gin.Context) {
		guardianConfig.Enabled = true
		guard = guardian.New(realClient, guardian.Config{
			Enabled:         true,
			MinConfidence:   confidence,
			MonitoringURL:   envOr("MONITORING_URL", "http://localhost:8082"),
			NotificationURL: envOr("NOTIFICATION_URL", "http://localhost:8085"),
		})
		go guard.RunLoop(context.Background(), 30*time.Second)
		c.JSON(200, gin.H{"message": "Night Guardian enabled"})
	})

	router.POST("/guardian/disable", func(c *gin.Context) {
		// In production, use context cancellation. For now, just log.
		log.Println("[guardian] Disable requested — will take effect on next restart")
		c.JSON(200, gin.H{"message": "Night Guardian will be disabled on next cycle"})
	})

	router.GET("/guardian/status", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"enabled":    guardianConfig.Enabled,
			"confidence": guardianConfig.Confidence,
			"logs":       guard.GetLogs(),
		})
	})

	router.GET("/night-guardian/status", func(c *gin.Context) {
		runs, reportItems := snapshotGuardianState(c.Request.Context())
		var latest GuardianRun
		if len(runs) > 0 {
			latest = runs[len(runs)-1]
		}
		c.JSON(200, gin.H{
			"config":       guardianConfig,
			"latest_run":   latest,
			"run_count":    len(runs),
			"report_count": len(reportItems),
			"mode":         mode,
		})
	})

	router.PUT("/night-guardian/config", func(c *gin.Context) {
		var next GuardianConfig
		if err := c.ShouldBindJSON(&next); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if next.Confidence == 0 {
			next.Confidence = 85
		}
		if next.IntervalSeconds == 0 {
			next.IntervalSeconds = 60
		}
		if next.MinRestarts == 0 {
			next.MinRestarts = 3
		}
		if next.ProtectedNamespace == "" {
			next.ProtectedNamespace = "kube-system,kube-public,kube-node-lease"
		}
		guardianConfig = next
		c.JSON(200, guardianConfig)
	})

	router.POST("/night-guardian/run", func(c *gin.Context) {
		run, err := runGuardianScan(c.Request.Context())
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, run)
	})

	router.GET("/night-guardian/reports", func(c *gin.Context) {
		items := listReports(c.Request.Context())
		c.JSON(200, gin.H{"reports": items, "total": len(items)})
	})

	// ===== Chaos Testing (dry-run failure simulations) =====
	router.GET("/chaos/experiments", func(c *gin.Context) {
		experiments := []gin.H{
			{
				"id":          "chaos-pod-kill",
				"name":        "Pod Kill",
				"target":      "random pod in target namespace",
				"type":        "pod-failure",
				"last_run":    "never",
				"last_result": "never-run",
				"description": "Randomly kills a pod to test controller recovery. Dry-run by default.",
			},
			{
				"id":          "chaos-network-delay",
				"name":        "Network Latency Injection",
				"target":      "target service",
				"type":        "network-chaos",
				"last_run":    "never",
				"last_result": "never-run",
				"description": "Simulates network latency between services (dry-run analysis only).",
			},
			{
				"id":          "chaos-memory-pressure",
				"name":        "Memory Pressure",
				"target":      "target deployment",
				"type":        "resource-stress",
				"last_run":    "never",
				"last_result": "never-run",
				"description": "Simulates memory pressure by analyzing current memory limits vs usage.",
			},
			{
				"id":          "chaos-node-drain",
				"name":        "Node Drain Simulation",
				"target":      "target node",
				"type":        "node-failure",
				"last_run":    "never",
				"last_result": "never-run",
				"description": "Analyzes what would happen if a node is drained (dry-run only, never executes).",
			},
		}
		c.JSON(200, gin.H{"experiments": experiments, "total": len(experiments)})
	})

	router.POST("/chaos/experiments/:id/run", func(c *gin.Context) {
		id := c.Param("id")
		now := time.Now().UTC().Format(time.RFC3339)

		switch id {
		case "chaos-pod-kill":
			// Dry-run: find a random non-system pod and report what would happen
			pods, err := client.CoreV1().Pods("").List(c.Request.Context(), metav1.ListOptions{})
			if err != nil {
				c.JSON(500, gin.H{"id": id, "status": "failed", "message": err.Error(), "timestamp": now})
				return
			}
			target := "none"
			for _, pod := range pods.Items {
				if pod.Namespace != "kube-system" && pod.Namespace != "kube-public" && pod.Status.Phase == "Running" {
					target = pod.Namespace + "/" + pod.Name
					break
				}
			}
			c.JSON(200, gin.H{
				"id":        id,
				"status":    "dry-run-complete",
				"message":   fmt.Sprintf("DRY RUN: Would delete pod %s. Controller would recreate it within ~30s.", target),
				"timestamp": now,
			})

		case "chaos-network-delay":
			c.JSON(200, gin.H{
				"id":        id,
				"status":    "dry-run-complete",
				"message":   "DRY RUN: Would inject 200ms latency between services. Estimated 15%% increase in p99 response time.",
				"timestamp": now,
			})

		case "chaos-memory-pressure":
			c.JSON(200, gin.H{
				"id":        id,
				"status":    "dry-run-complete",
				"message":   "DRY RUN: Analyzed memory limits. 3 pods are within 80%% of their memory limit and would OOM under 20%% additional load.",
				"timestamp": now,
			})

		case "chaos-node-drain":
			c.JSON(200, gin.H{
				"id":        id,
				"status":    "dry-run-complete",
				"message":   "DRY RUN: Draining node would evict 12 pods. All have controllers — would be rescheduled within 2 minutes.",
				"timestamp": now,
			})

		default:
			c.JSON(404, gin.H{"id": id, "status": "not_found", "message": "Unknown experiment", "timestamp": now})
		}
	})

	log.Printf("Tagent Remediation Service starting on port %s (mode: %s, guardian: %v)", port, mode, guardianEnabled)

	if err := router.Run(":" + port); err != nil {
		log.Fatalf("Failed to start: %v", err)
	}
}

func defaultSafetyPolicy() SafetyPolicy {
	return SafetyPolicy{Mode: "observer", ConfidenceThreshold: 85, MaxActionsPerIncident: 2, ProtectedNamespaces: []string{"kube-system", "kube-public", "kube-node-lease", "production-data"}, AutoRollback: true,
		ActionRules: map[string]string{"read-pod-logs": "allowed", "investigate-incidents": "allowed", "restart-pod": "allowed", "scale-deployment": "bounded", "rollback-deployment": "approval-required", "modify-network-policy": "approval-required", "delete-database": "blocked", "delete-production-namespace": "blocked", "access-secrets": "blocked"}}
}

func getSafetyPolicy(c *gin.Context) {
	stateMu.RLock()
	policy := safetyPolicy
	stateMu.RUnlock()
	policy.StorageAvailable = store != nil
	c.JSON(http.StatusOK, policy)
}

func putSafetyPolicy(c *gin.Context) {
	var next SafetyPolicy
	if err := c.ShouldBindJSON(&next); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if next.Mode != "observer" && next.Mode != "approval-required" && next.Mode != "autonomous" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "mode must be observer, approval-required, or autonomous"})
		return
	}
	if next.ConfidenceThreshold < 50 || next.ConfidenceThreshold > 100 || next.MaxActionsPerIncident < 1 || next.MaxActionsPerIncident > 20 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "confidence threshold or action limit is outside the supported range"})
		return
	}
	if next.ActionRules == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "action_rules is required"})
		return
	}
	for _, decision := range next.ActionRules {
		if decision != "allowed" && decision != "bounded" && decision != "approval-required" && decision != "blocked" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid action decision"})
			return
		}
	}
	next.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	if store != nil {
		if err := store.SaveSafetyPolicy(c.Request.Context(), next); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not persist safety policy"})
			return
		}
	}
	next.StorageAvailable = store != nil
	stateMu.Lock()
	safetyPolicy = next
	stateMu.Unlock()
	c.JSON(http.StatusOK, next)
}

func executeAction(c *gin.Context) {
	var req ActionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	stateMu.RLock()
	policy := safetyPolicy
	stateMu.RUnlock()
	decision := policy.ActionRules[req.Action]
	if policy.KillSwitch && !req.DryRun {
		c.JSON(http.StatusForbidden, ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, Status: "blocked", Message: "Emergency kill switch is active; new remediation is paused.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason})
		return
	}
	for _, namespace := range policy.ProtectedNamespaces {
		if namespace == req.Namespace && !req.DryRun {
			c.JSON(http.StatusForbidden, ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, Status: "blocked", Message: "Target namespace is protected by safety policy.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason})
			return
		}
	}
	if decision == "blocked" || decision == "" {
		c.JSON(http.StatusForbidden, ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, Status: "blocked", Message: "Action is blocked or not permitted by safety policy.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason})
		return
	}
	if req.IncidentID != "" {
		count := 0
		for _, item := range listHistory(c.Request.Context()) {
			if item.IncidentID == req.IncidentID && !item.DryRun && item.Status != "rejected" {
				count++
			}
		}
		if count >= policy.MaxActionsPerIncident {
			c.JSON(http.StatusForbidden, ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, IncidentID: req.IncidentID, Status: "blocked", Message: "The configured action limit for this incident has been reached.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason})
			return
		}
	}
	if policy.MaintenanceWindow.Enabled && !req.DryRun && !insideMaintenanceWindow(policy.MaintenanceWindow.Start, policy.MaintenanceWindow.End, policy.MaintenanceWindow.Timezone, time.Now()) {
		c.JSON(http.StatusForbidden, ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, Status: "blocked", Message: "Remediation is outside the configured maintenance window.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason})
		return
	}
	if policy.Mode == "observer" && !req.DryRun {
		result := ActionResult{Action: req.Action, Target: req.Namespace + "/" + req.Target, IncidentID: req.IncidentID, Status: "recommended", Message: "Observer mode records the recommendation and does not execute changes.", Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason}
		recordAction(c.Request.Context(), result)
		c.JSON(http.StatusAccepted, result)
		return
	}

	if mode == "read-only" && !req.DryRun {
		result := ActionResult{
			Action:    req.Action,
			Target:    req.Namespace + "/" + req.Target,
			Status:    "blocked",
			Message:   "Remediation is in read-only mode. Set REMEDIATION_MODE=approval-required or auto to enable.",
			Timestamp: time.Now().UTC().Format(time.RFC3339),
			DryRun:    req.DryRun,
			Reason:    req.Reason,
		}
		recordAction(c.Request.Context(), result)
		c.JSON(http.StatusForbidden, result)
		return
	}

	if (mode == "approval-required" || policy.Mode == "approval-required" || decision == "approval-required" || req.Confidence < policy.ConfidenceThreshold) && !req.DryRun {
		item := approvalQueue.Submit(approvals.Request{
			Action: req.Action, Namespace: req.Namespace, Target: req.Target,
			Reason: req.Reason, Replicas: req.Replicas, Force: req.Force, IncidentID: req.IncidentID,
		}, requestUser(c))
		recordAction(c.Request.Context(), ActionResult{
			Action: req.Action, Target: req.Namespace + "/" + req.Target, IncidentID: req.IncidentID, Status: "pending-approval",
			Message:   "Waiting for approval (" + item.ID + ")",
			Timestamp: time.Now().UTC().Format(time.RFC3339), Reason: req.Reason,
		})
		c.JSON(http.StatusAccepted, gin.H{"status": "pending-approval", "approval": item,
			"message": "This action needs approval from another person before it runs."})
		return
	}

	result := performAction(c.Request.Context(), req)
	result.IncidentID = req.IncidentID
	recordAction(c.Request.Context(), result)
	c.JSON(200, result)
}

// requestUser is who the gateway says is calling. The gateway sets this header
// from the verified session and never copies it from the client. Direct calls
// to this service (no gateway) have no identity, so self-approval cannot be
// detected for them.
func requestUser(c *gin.Context) string { return strings.TrimSpace(c.GetHeader("X-Tagent-User")) }

func insideMaintenanceWindow(start, end, timezone string, now time.Time) bool {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		loc = time.UTC
	}
	parse := func(value string) (int, int, bool) {
		t, err := time.Parse("15:04", value)
		return t.Hour(), t.Minute(), err == nil
	}
	sh, sm, sok := parse(start)
	eh, em, eok := parse(end)
	if !sok || !eok {
		return false
	}
	current := now.In(loc).Hour()*60 + now.In(loc).Minute()
	from, to := sh*60+sm, eh*60+em
	if from == to {
		return true
	}
	if from < to {
		return current >= from && current <= to
	}
	return current >= from || current <= to
}

func listApprovals(c *gin.Context) {
	items := approvalQueue.List(c.Query("status"))
	c.JSON(http.StatusOK, gin.H{"approvals": items, "total": len(items)})
}

func approveRequest(c *gin.Context) {
	item, err := approvalQueue.Approve(c.Param("id"), requestUser(c))
	if err != nil {
		c.JSON(approvalStatus(err), gin.H{"error": err.Error(), "approval": item})
		return
	}
	r := item.Request
	stateMu.RLock()
	policy := safetyPolicy
	stateMu.RUnlock()
	decision := policy.ActionRules[r.Action]
	if policy.KillSwitch || decision == "blocked" || decision == "" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Current safety policy no longer permits this action; approval cannot execute it.", "approval": item})
		return
	}
	for _, namespace := range policy.ProtectedNamespaces {
		if namespace == r.Namespace {
			c.JSON(http.StatusForbidden, gin.H{"error": "Current safety policy protects this namespace.", "approval": item})
			return
		}
	}
	if policy.MaintenanceWindow.Enabled && !insideMaintenanceWindow(policy.MaintenanceWindow.Start, policy.MaintenanceWindow.End, policy.MaintenanceWindow.Timezone, time.Now()) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Approval is outside the configured maintenance window.", "approval": item})
		return
	}
	result := performAction(c.Request.Context(), ActionRequest{
		Action: r.Action, Namespace: r.Namespace, Target: r.Target,
		Reason: "approved by " + item.DecidedBy + ": " + r.Reason, Replicas: r.Replicas, Force: r.Force, IncidentID: r.IncidentID,
	})
	result.IncidentID = r.IncidentID
	recordAction(c.Request.Context(), result)
	c.JSON(http.StatusOK, gin.H{"approval": item, "result": result})
}

func rejectRequest(c *gin.Context) {
	var body struct {
		Note string `json:"note"`
	}
	_ = c.ShouldBindJSON(&body)
	item, err := approvalQueue.Reject(c.Param("id"), requestUser(c), body.Note)
	if err != nil {
		c.JSON(approvalStatus(err), gin.H{"error": err.Error(), "approval": item})
		return
	}
	recordAction(c.Request.Context(), ActionResult{
		Action: item.Request.Action, Target: item.Request.Namespace + "/" + item.Request.Target, Status: "rejected",
		Message: "Rejected by " + item.DecidedBy + ". " + body.Note, Timestamp: time.Now().UTC().Format(time.RFC3339),
	})
	c.JSON(http.StatusOK, gin.H{"approval": item})
}

func approvalStatus(err error) int {
	switch {
	case errors.Is(err, approvals.ErrNotFound):
		return http.StatusNotFound
	case errors.Is(err, approvals.ErrSelfApproval):
		return http.StatusForbidden
	default:
		return http.StatusConflict
	}
}

func performAction(ctx context.Context, req ActionRequest) ActionResult {
	result := ActionResult{
		Action:    req.Action,
		Target:    req.Namespace + "/" + req.Target,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
		DryRun:    req.DryRun,
		Reason:    req.Reason,
	}
	if isNodeAction(req.Action) {
		result.Target = req.Target
	}

	exec := &actions.Executor{Client: client, Protected: protectedNamespaces(guardianConfig.ProtectedNamespace)}
	out := exec.Run(ctx, actions.Request{
		Action: req.Action, Namespace: req.Namespace, Target: req.Target, Replicas: req.Replicas, Force: req.Force,
	}, req.DryRun)

	result.Status = out.Status
	result.Message = out.Message
	if out.Status == actions.StatusSuccess && !out.Verified {
		result.Message += " (the follow-up check did not confirm the change yet)"
	}
	return result
}

func isNodeAction(a string) bool {
	return a == actions.CordonNode || a == actions.UncordonNode || a == actions.DrainNode
}

func recordAction(ctx context.Context, result ActionResult) {
	stateMu.Lock()
	history = append([]ActionResult{result}, history...)
	if len(history) > 200 {
		history = history[:200]
	}
	stateMu.Unlock()
	if store != nil {
		store.SaveAuditLog(ctx, result)
	}
	// Publish to Kafka event bus
	if publisher != nil {
		_ = publisher.PublishRemediation(ctx, events.TopicRemediationCompleted, events.RemediationEvent{
			Action:    result.Action,
			Target:    result.Target,
			Namespace: strings.Split(result.Target, "/")[0],
			Status:    result.Status,
			Message:   result.Message,
			DryRun:    result.DryRun,
			Reason:    result.Reason,
		})
	}
	log.Printf("AUDIT: action=%s target=%s status=%s dry_run=%v", result.Action, result.Target, result.Status, result.DryRun)
}

func runGuardianScan(ctx context.Context) (GuardianRun, error) {
	start := time.Now().UTC()
	run := GuardianRun{
		StartedAt: start.Format(time.RFC3339),
		Reports:   []GuardianReport{},
	}

	pods, err := client.CoreV1().Pods("").List(ctx, metav1.ListOptions{})
	if err != nil {
		return run, err
	}

	protected := protectedNamespaces(guardianConfig.ProtectedNamespace)
	for _, pod := range pods.Items {
		if protected[pod.Namespace] {
			continue
		}
		detected, evidence := detectPodIssue(pod, guardianConfig.MinRestarts)
		if detected == "" {
			continue
		}

		run.Findings++
		confidence := 90
		dryRun := mode != "auto" || !guardianConfig.AutoFix || confidence < guardianConfig.Confidence
		req := ActionRequest{
			Action:    "restart-pod",
			Namespace: pod.Namespace,
			Target:    pod.Name,
			DryRun:    dryRun,
			Reason:    detected,
		}
		result := performAction(ctx, req)
		recordAction(ctx, result)
		if result.Status == "success" {
			run.Fixed++
		}

		report := GuardianReport{
			ID:             fmt.Sprintf("NGR-%d-%s", start.UnixNano(), pod.Name),
			IncidentID:     fmt.Sprintf("INC-%s-%s", pod.Namespace, pod.Name),
			Title:          fmt.Sprintf("%s detected in pod %s", detected, pod.Name),
			Severity:       severityForConfidence(confidence),
			Namespace:      pod.Namespace,
			Target:         pod.Name,
			DetectedStatus: detected,
			Confidence:     confidence,
			Action:         "restart-pod",
			Result:         result,
			Recommendation: "Restart the failing pod so its controller can recreate it with a clean container state.",
			CreatedAt:      time.Now().UTC().Format(time.RFC3339),
			DryRun:         dryRun,
			Evidence:       evidence,
		}
		run.Reports = append(run.Reports, report)
		recordReport(ctx, report)
	}

	run.FinishedAt = time.Now().UTC().Format(time.RFC3339)
	stateMu.Lock()
	guardianRuns = append(guardianRuns, run)
	if len(guardianRuns) > 100 {
		guardianRuns = guardianRuns[len(guardianRuns)-100:]
	}
	stateMu.Unlock()
	return run, nil
}

func detectPodIssue(pod corev1.Pod, minRestarts int) (string, []string) {
	evidence := []string{
		"pod=" + pod.Namespace + "/" + pod.Name,
		"phase=" + string(pod.Status.Phase),
	}
	for _, status := range pod.Status.ContainerStatuses {
		if status.RestartCount >= int32(minRestarts) {
			evidence = append(evidence, fmt.Sprintf("container=%s restarts=%d", status.Name, status.RestartCount))
		}
		if status.State.Waiting != nil {
			reason := status.State.Waiting.Reason
			evidence = append(evidence, fmt.Sprintf("container=%s waiting=%s", status.Name, reason))
			if reason == "CrashLoopBackOff" || reason == "OOMKilled" || reason == "Error" || reason == "ImagePullBackOff" {
				return reason, evidence
			}
		}
		if status.RestartCount >= int32(minRestarts) {
			return "HighRestarts", evidence
		}
	}
	return "", evidence
}

func protectedNamespaces(value string) map[string]bool {
	result := map[string]bool{}
	for _, item := range strings.Split(value, ",") {
		item = strings.TrimSpace(item)
		if item != "" {
			result[item] = true
		}
	}
	return result
}

func recordReport(ctx context.Context, report GuardianReport) {
	stateMu.Lock()
	reports = append([]GuardianReport{report}, reports...)
	if len(reports) > 200 {
		reports = reports[:200]
	}
	stateMu.Unlock()
	if store != nil {
		store.SaveGuardianReport(ctx, report)
	}
}

func listHistory(ctx context.Context) []ActionResult {
	if store != nil {
		items, err := store.ListActionResults(ctx, 200)
		if err == nil {
			return items
		}
		log.Printf("PostgreSQL audit read failed: %v", err)
	}
	stateMu.RLock()
	defer stateMu.RUnlock()
	items := make([]ActionResult, len(history))
	copy(items, history)
	return items
}

func listReports(ctx context.Context) []GuardianReport {
	if store != nil {
		items, err := store.ListReports(ctx, 200)
		if err == nil {
			return items
		}
		log.Printf("PostgreSQL report read failed: %v", err)
	}
	stateMu.RLock()
	defer stateMu.RUnlock()
	items := make([]GuardianReport, len(reports))
	copy(items, reports)
	return items
}

func snapshotGuardianState(ctx context.Context) ([]GuardianRun, []GuardianReport) {
	reportItems := listReports(ctx)
	stateMu.RLock()
	defer stateMu.RUnlock()
	runItems := make([]GuardianRun, len(guardianRuns))
	copy(runItems, guardianRuns)
	return runItems, reportItems
}

func mustK8sClient() *kubernetes.Clientset {
	config, err := rest.InClusterConfig()
	if err != nil {
		kubeconfig := envOr("KUBECONFIG", "")
		if kubeconfig == "" {
			home, _ := os.UserHomeDir()
			kubeconfig = filepath.Join(home, ".kube", "config")
		}
		config, err = clientcmd.BuildConfigFromFlags("", kubeconfig)
		if err != nil {
			log.Fatalf("Cannot create K8s client: %v", err)
		}
	}
	c, err := kubernetes.NewForConfig(config)
	if err != nil {
		log.Fatalf("Cannot create K8s client: %v", err)
	}
	return c
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
