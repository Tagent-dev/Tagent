package main

import (
	"testing"

	"github.com/tagent-ai/tagent/backend/services/notification/internal/escalation"
)

func TestPolicyWorkflowComesFromConfigAndProviderState(t *testing.T) {
	cfg := escalation.Config{Enabled: true, PrimaryEmail: "oncall@example.com", PrimaryPhone: "+100", SecondaryPhone: "+200", PhoneDelayMin: 4, AutoFixDelayMin: 12}
	doc := escalation.LegacyWorkflow(cfg)
	stages := policyWorkflow(doc, map[string]bool{"email": true, "twilio": true})
	if len(stages) != 5 {
		t.Fatalf("stages=%d", len(stages))
	}
	if stages[2].DelaySeconds != 240 || stages[3].DelaySeconds != 360 || stages[4].DelaySeconds != 720 {
		t.Fatalf("delays=%+v", stages)
	}
	if !stages[1].ProviderConfigured || !stages[1].TargetConfigured {
		t.Fatalf("email stage=%+v", stages[1])
	}
	if stages[0].ProviderConfigured || !stages[0].TargetConfigured {
		t.Fatalf("Slack should reflect missing data: %+v", stages[0])
	}
	if stages[4].Kind != escalation.StageManualReview || !stages[4].ProviderConfigured {
		t.Fatalf("manual stage=%+v", stages[4])
	}
}
