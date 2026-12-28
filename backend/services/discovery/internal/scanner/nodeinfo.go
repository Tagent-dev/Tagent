package scanner

import (
	corev1 "k8s.io/api/core/v1"
)

// firstLabel returns the first non-empty label among keys (current, then legacy names).
func firstLabel(labels map[string]string, keys ...string) string {
	for _, k := range keys {
		if v := labels[k]; v != "" {
			return v
		}
	}
	return ""
}

// activePressure lists node conditions other than Ready that are True
// (MemoryPressure, DiskPressure, PIDPressure, NetworkUnavailable, ...).
func activePressure(conds []corev1.NodeCondition) []string {
	out := []string{}
	for _, c := range conds {
		if c.Type != corev1.NodeReady && c.Status == corev1.ConditionTrue {
			out = append(out, string(c.Type))
		}
	}
	return out
}
