package escalation

import (
	"context"
	"fmt"
	"log"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
)

// Config is the compatibility policy and contact configuration.
type Config struct {
	Enabled          bool   `json:"enabled"`
	PrimaryPhone     string `json:"primary_phone"`
	PrimaryEmail     string `json:"primary_email"`
	PrimarySlackUser string `json:"primary_slack_user"`
	SecondaryPhone   string `json:"secondary_phone"`
	SecondaryEmail   string `json:"secondary_email"`
	PhoneDelayMin    int    `json:"phone_delay_min"`
	AutoFixDelayMin  int    `json:"auto_fix_delay_min"`
	QuietStart       string `json:"quiet_start"`
	QuietEnd         string `json:"quiet_end"`
	MinSeverity      string `json:"min_severity"`
	SlackWebhookURL  string `json:"-"`
	TwilioAccountSID string `json:"-"`
	TwilioAuthToken  string `json:"-"`
	TwilioFromNumber string `json:"-"`
	SmtpHost         string `json:"-"`
	SmtpPort         string `json:"-"`
	SmtpUser         string `json:"-"`
	SmtpPassword     string `json:"-"`
}

const (
	StageNotify          = "notify"
	StageManualReview    = "manual_review"
	TargetDefault        = "provider_default"
	TargetPrimaryEmail   = "primary_email"
	TargetSecondaryEmail = "secondary_email"
	TargetPrimaryPhone   = "primary_phone"
	TargetSecondaryPhone = "secondary_phone"
)

type StageDefinition struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Kind        string `json:"kind"`
	ProviderID  string `json:"provider_id,omitempty"`
	WaitSeconds int    `json:"wait_seconds"`
	TargetMode  string `json:"target_mode"`
	Enabled     bool   `json:"enabled"`
}

type WorkflowDocument struct {
	SchemaVersion    int               `json:"schema_version"`
	ResourceVersion  string            `json:"resource_version,omitempty"`
	Policy           Config            `json:"policy"`
	Stages           []StageDefinition `json:"stages"`
	StorageAvailable bool              `json:"storage_available"`
	UpdatedAt        time.Time         `json:"updated_at"`
}

type EscalationStep struct {
	Level      int       `json:"level"`
	StageID    string    `json:"stage_id,omitempty"`
	ProviderID string    `json:"provider_id,omitempty"`
	Channel    string    `json:"channel"`
	Status     string    `json:"status"`
	Target     string    `json:"target"`
	SentAt     time.Time `json:"sent_at"`
	Message    string    `json:"message"`
	ErrorMsg   string    `json:"error_msg,omitempty"`
}

type ActiveEscalation struct {
	ID                      string            `json:"id"`
	IncidentID              string            `json:"incident_id"`
	IncidentTitle           string            `json:"incident_title"`
	Severity                string            `json:"severity"`
	Status                  string            `json:"status"`
	StartedAt               time.Time         `json:"started_at"`
	AcknowledgedAt          *time.Time        `json:"acknowledged_at,omitempty"`
	AcknowledgedBy          string            `json:"acknowledged_by,omitempty"`
	Steps                   []EscalationStep  `json:"steps"`
	CurrentLevel            int               `json:"current_level"`
	PlannedStageCount       int               `json:"planned_stage_count"`
	WorkflowResourceVersion string            `json:"workflow_resource_version,omitempty"`
	Plan                    []StageDefinition `json:"plan"`
	planned                 []StageDefinition
	policy                  Config
	cancel                  context.CancelFunc
}

type Sender interface {
	Send(context.Context, string, providers.Message) (providers.Result, error)
}
type Persister interface {
	Load(context.Context, Config) (WorkflowDocument, error)
	Save(context.Context, WorkflowDocument) (WorkflowDocument, error)
}
type ProviderInspector interface {
	Supports(string) bool
	Configured(context.Context, string) bool
}

type Engine struct {
	workflow  WorkflowDocument
	active    map[string]*ActiveEscalation
	history   []ActiveEscalation
	mu        sync.RWMutex
	sender    Sender
	store     Persister
	inspector ProviderInspector
	paused    bool
	pauseCh   chan struct{}
}

func LegacyWorkflow(cfg Config) WorkflowDocument {
	manualWait := cfg.AutoFixDelayMin*60 - (cfg.PhoneDelayMin*60 + 120)
	if manualWait < 0 {
		manualWait = 0
	}
	return WorkflowDocument{SchemaVersion: 1, Policy: cfg, Stages: []StageDefinition{
		{ID: "stage-slack", Label: "Slack", Kind: StageNotify, ProviderID: "slack", WaitSeconds: 0, TargetMode: TargetDefault, Enabled: true},
		{ID: "stage-email", Label: "Email", Kind: StageNotify, ProviderID: "email", WaitSeconds: 0, TargetMode: TargetPrimaryEmail, Enabled: true},
		{ID: "stage-sms-primary", Label: "Twilio SMS (Primary)", Kind: StageNotify, ProviderID: "twilio", WaitSeconds: cfg.PhoneDelayMin * 60, TargetMode: TargetPrimaryPhone, Enabled: true},
		{ID: "stage-sms-backup", Label: "Twilio SMS (Backup)", Kind: StageNotify, ProviderID: "twilio", WaitSeconds: 120, TargetMode: TargetSecondaryPhone, Enabled: true},
		{ID: "stage-manual", Label: "Manual review", Kind: StageManualReview, ProviderID: "slack", WaitSeconds: manualWait, TargetMode: TargetDefault, Enabled: true},
	}, UpdatedAt: time.Now().UTC()}
}

func New(cfg Config, sender Sender, options ...any) *Engine {
	e := &Engine{workflow: LegacyWorkflow(cfg), active: map[string]*ActiveEscalation{}, sender: sender, pauseCh: make(chan struct{})}
	for _, o := range options {
		switch v := o.(type) {
		case Persister:
			e.store = v
		case ProviderInspector:
			e.inspector = v
		}
	}
	if e.store != nil {
		if doc, err := e.store.Load(context.Background(), cfg); err == nil {
			e.workflow = doc
		} else {
			log.Printf("[escalation] workflow store unavailable: %v", err)
		}
	}
	return e
}
func (e *Engine) RunLoop() {}
func (e *Engine) Stop() {
	e.mu.Lock()
	defer e.mu.Unlock()
	for _, a := range e.active {
		if a.cancel != nil {
			a.cancel()
		}
	}
}
func (e *Engine) GetConfig() Config { e.mu.RLock(); defer e.mu.RUnlock(); return e.workflow.Policy }
func (e *Engine) GetWorkflow() WorkflowDocument {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return copyWorkflow(e.workflow)
}
func copyStages(in []StageDefinition) []StageDefinition { return append([]StageDefinition(nil), in...) }
func copyWorkflow(in WorkflowDocument) WorkflowDocument { in.Stages = copyStages(in.Stages); return in }

func (e *Engine) SaveWorkflow(ctx context.Context, doc WorkflowDocument) (WorkflowDocument, error) {
	if err := e.ValidateWorkflow(ctx, doc); err != nil {
		return WorkflowDocument{}, err
	}
	doc.SchemaVersion = 1
	doc.UpdatedAt = time.Now().UTC()
	doc.StorageAvailable = e.store != nil
	if e.store == nil {
		return WorkflowDocument{}, fmt.Errorf("workflow persistence is unavailable")
	}
	saved, err := e.store.Save(ctx, doc)
	if err != nil {
		return WorkflowDocument{}, err
	}
	e.mu.Lock()
	e.workflow = copyWorkflow(saved)
	e.mu.Unlock()
	return saved, nil
}
func (e *Engine) UpdateConfig(cfg Config) error {
	doc := e.GetWorkflow()
	doc.Policy = cfg
	_, err := e.SaveWorkflow(context.Background(), doc)
	return err
}
func (e *Engine) ValidateWorkflow(ctx context.Context, doc WorkflowDocument) error {
	if len(doc.Stages) == 0 || len(doc.Stages) > 50 {
		return fmt.Errorf("workflow must have 1 to 50 stages")
	}
	seen := map[string]bool{}
	manual := -1
	enabled := 0
	for i, s := range doc.Stages {
		if strings.TrimSpace(s.ID) == "" || seen[s.ID] {
			return fmt.Errorf("stage IDs must be unique and non-empty")
		}
		seen[s.ID] = true
		if len(strings.TrimSpace(s.Label)) < 1 || len(s.Label) > 80 {
			return fmt.Errorf("stage %d label must be 1 to 80 characters", i+1)
		}
		if s.WaitSeconds < 0 || s.WaitSeconds > 7*24*3600 {
			return fmt.Errorf("stage %d wait must be between 0 and 604800 seconds", i+1)
		}
		if !s.Enabled {
			continue
		}
		enabled++
		switch s.Kind {
		case StageNotify:
			if e.inspector != nil && !e.inspector.Supports(s.ProviderID) {
				return fmt.Errorf("stage %d uses unsupported provider %q", i+1, s.ProviderID)
			}
		case StageManualReview:
			if manual >= 0 {
				return fmt.Errorf("only one manual review stage is allowed")
			}
			manual = i
		default:
			return fmt.Errorf("stage %d kind is invalid", i+1)
		}
		if !validTarget(s.TargetMode) {
			return fmt.Errorf("stage %d target mode is invalid", i+1)
		}
	}
	if doc.Policy.Enabled && enabled == 0 {
		return fmt.Errorf("enabled policy needs at least one enabled stage")
	}
	if manual >= 0 {
		for i := manual + 1; i < len(doc.Stages); i++ {
			if doc.Stages[i].Enabled {
				return fmt.Errorf("manual review must be the last enabled stage")
			}
		}
	}
	if _, ok := map[string]bool{"low": true, "medium": true, "high": true, "critical": true}[doc.Policy.MinSeverity]; !ok {
		return fmt.Errorf("minimum severity is invalid")
	}
	return nil
}
func validTarget(v string) bool {
	switch v {
	case TargetDefault, TargetPrimaryEmail, TargetSecondaryEmail, TargetPrimaryPhone, TargetSecondaryPhone:
		return true
	}
	return false
}
func resolveTarget(cfg Config, mode string) []string {
	switch mode {
	case TargetPrimaryEmail:
		return nonEmpty(cfg.PrimaryEmail)
	case TargetSecondaryEmail:
		return nonEmpty(cfg.SecondaryEmail)
	case TargetPrimaryPhone:
		return nonEmpty(cfg.PrimaryPhone)
	case TargetSecondaryPhone:
		return nonEmpty(cfg.SecondaryPhone)
	}
	return nil
}
func nonEmpty(v string) []string {
	if strings.TrimSpace(v) == "" {
		return nil
	}
	return []string{v}
}

func (e *Engine) Trigger(incidentID, title, severity string) *ActiveEscalation {
	e.mu.Lock()
	defer e.mu.Unlock()
	policy := e.workflow.Policy
	if !policy.Enabled || !meetsSeverity(policy.MinSeverity, severity) {
		return nil
	}
	if x := e.active[incidentID]; x != nil {
		return copyEsc(x)
	}
	stages := []StageDefinition{}
	for _, s := range e.workflow.Stages {
		if s.Enabled {
			stages = append(stages, s)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	a := &ActiveEscalation{ID: fmt.Sprintf("ESC-%d", time.Now().UnixNano()), IncidentID: incidentID, IncidentTitle: title, Severity: severity, Status: "active", StartedAt: time.Now().UTC(), Steps: []EscalationStep{}, PlannedStageCount: len(stages), WorkflowResourceVersion: e.workflow.ResourceVersion, planned: copyStages(stages), Plan: copyStages(stages), policy: policy, cancel: cancel}
	e.active[incidentID] = a
	go e.run(ctx, a.ID, incidentID)
	return copyEsc(a)
}
func meetsSeverity(min, severity string) bool {
	rank := map[string]int{"low": 1, "medium": 2, "high": 3, "critical": 4}
	return rank[severity] >= rank[min]
}
func (e *Engine) run(ctx context.Context, escID, incidentID string) {
	for _, stage := range e.plan(incidentID) {
		if !e.waitUntilResumed(ctx) {
			return
		}
		if stage.WaitSeconds > 0 {
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Duration(stage.WaitSeconds) * time.Second):
			}
		}
		if !e.waitUntilResumed(ctx) {
			return
		}
		e.execute(ctx, escID, incidentID, stage)
		if stage.Kind == StageManualReview {
			return
		}
	}
	e.finish(incidentID, "exhausted")
}
func (e *Engine) plan(id string) []StageDefinition {
	e.mu.RLock()
	defer e.mu.RUnlock()
	if a := e.active[id]; a != nil {
		return copyStages(a.planned)
	}
	return nil
}
func (e *Engine) execute(ctx context.Context, escID, incidentID string, stage StageDefinition) {
	e.mu.RLock()
	a := e.active[incidentID]
	if a == nil || a.ID != escID {
		e.mu.RUnlock()
		return
	}
	title, severity, policy := a.IncidentTitle, a.Severity, a.policy
	e.mu.RUnlock()
	step := EscalationStep{StageID: stage.ID, ProviderID: stage.ProviderID, Channel: stage.Kind, Target: stage.TargetMode, SentAt: time.Now().UTC(), Message: fmt.Sprintf("Escalation stage %s for %s", stage.Label, title), Status: "sent"}
	if stage.Kind == StageManualReview {
		step.Channel = "manual-action"
		if stage.ProviderID != "" && e.sender != nil {
			_, err := e.sender.Send(ctx, stage.ProviderID, providers.Message{Title: title, Body: "Manual review is required before remediation.", Severity: severity, DedupKey: incidentID, Metadata: map[string]string{"incident_id": incidentID, "source": "tagent-escalation"}})
			if err != nil {
				step.Status, step.ErrorMsg = "failed", err.Error()
			}
		}
		e.appendAndFinish(incidentID, escID, step, "manual_action_required")
		return
	}
	step.Channel = stage.ProviderID
	recipients := resolveTarget(policy, stage.TargetMode)
	if stage.TargetMode != TargetDefault && len(recipients) == 0 {
		step.Status, step.ErrorMsg = "skipped", "target is not configured"
	} else if e.sender == nil {
		step.Status, step.ErrorMsg = "failed", "integration sender is unavailable"
	} else {
		_, err := e.sender.Send(ctx, stage.ProviderID, providers.Message{Title: title, Body: step.Message, Severity: severity, DedupKey: incidentID, To: recipients, Metadata: map[string]string{"incident_id": incidentID, "source": "tagent-escalation"}})
		if err != nil {
			step.Status, step.ErrorMsg = "failed", err.Error()
		}
	}
	e.mu.Lock()
	if a := e.active[incidentID]; a != nil && a.ID == escID {
		step.Level = len(a.Steps) + 1
		a.Steps = append(a.Steps, step)
		a.CurrentLevel = len(a.Steps)
	}
	e.mu.Unlock()
}
func (e *Engine) appendAndFinish(id, escID string, step EscalationStep, status string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	a := e.active[id]
	if a == nil || a.ID != escID {
		return
	}
	step.Level = len(a.Steps) + 1
	a.Steps = append(a.Steps, step)
	a.CurrentLevel = len(a.Steps)
	a.Status = status
	e.history = append([]ActiveEscalation{*copyEsc(a)}, e.history...)
	if len(e.history) > 100 {
		e.history = e.history[:100]
	}
	delete(e.active, id)
}
func (e *Engine) finish(id, status string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	a := e.active[id]
	if a == nil {
		return
	}
	a.Status = status
	e.history = append([]ActiveEscalation{*copyEsc(a)}, e.history...)
	delete(e.active, id)
}
func (e *Engine) Acknowledge(id, by string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	a := e.active[id]
	if a == nil {
		return false
	}
	if a.cancel != nil {
		a.cancel()
	}
	now := time.Now().UTC()
	a.Status = "acknowledged"
	a.AcknowledgedAt = &now
	a.AcknowledgedBy = by
	e.history = append([]ActiveEscalation{*copyEsc(a)}, e.history...)
	delete(e.active, id)
	return true
}
func (e *Engine) GetActive() []ActiveEscalation {
	e.mu.RLock()
	defer e.mu.RUnlock()
	out := make([]ActiveEscalation, 0, len(e.active))
	for _, a := range e.active {
		out = append(out, *copyEsc(a))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].StartedAt.After(out[j].StartedAt) })
	return out
}
func (e *Engine) GetHistory() []ActiveEscalation {
	e.mu.RLock()
	defer e.mu.RUnlock()
	out := make([]ActiveEscalation, len(e.history))
	for i := range e.history {
		out[i] = *copyEsc(&e.history[i])
	}
	return out
}
func copyEsc(a *ActiveEscalation) *ActiveEscalation {
	if a == nil {
		return nil
	}
	b := *a
	b.Steps = append([]EscalationStep(nil), a.Steps...)
	b.Plan = copyStages(a.planned)
	b.planned = nil
	b.cancel = nil
	return &b
}

func (e *Engine) Pause() {
	e.mu.Lock()
	defer e.mu.Unlock()
	if !e.paused {
		e.paused = true
		e.pauseCh = make(chan struct{})
	}
}
func (e *Engine) Resume() {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.paused {
		e.paused = false
		close(e.pauseCh)
	}
}
func (e *Engine) IsPaused() bool { e.mu.RLock(); defer e.mu.RUnlock(); return e.paused }
func (e *Engine) waitUntilResumed(ctx context.Context) bool {
	e.mu.RLock()
	paused, ch := e.paused, e.pauseCh
	e.mu.RUnlock()
	if !paused {
		return true
	}
	select {
	case <-ctx.Done():
		return false
	case <-ch:
		return true
	}
}
