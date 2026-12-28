package scanner

import (
	"testing"

	corev1 "k8s.io/api/core/v1"
)

func TestFirstLabelPrefersCurrentKey(t *testing.T) {
	l := map[string]string{"failure-domain.beta.kubernetes.io/zone": "old", "topology.kubernetes.io/zone": "us-east-1a"}
	if got := firstLabel(l, "topology.kubernetes.io/zone", "failure-domain.beta.kubernetes.io/zone"); got != "us-east-1a" {
		t.Fatalf("got %q", got)
	}
	if got := firstLabel(map[string]string{"failure-domain.beta.kubernetes.io/zone": "old"}, "topology.kubernetes.io/zone", "failure-domain.beta.kubernetes.io/zone"); got != "old" {
		t.Fatalf("legacy fallback: got %q", got)
	}
}

func TestActivePressureIgnoresReadyAndFalse(t *testing.T) {
	got := activePressure([]corev1.NodeCondition{
		{Type: corev1.NodeReady, Status: corev1.ConditionTrue},
		{Type: corev1.NodeMemoryPressure, Status: corev1.ConditionFalse},
		{Type: corev1.NodeDiskPressure, Status: corev1.ConditionTrue},
	})
	if len(got) != 1 || got[0] != "DiskPressure" {
		t.Fatalf("got %v", got)
	}
}
