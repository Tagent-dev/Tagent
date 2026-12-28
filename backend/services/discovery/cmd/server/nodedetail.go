package main

import (
	"math"
	"time"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	"sigs.k8s.io/yaml"
)

func timeOrEmpty(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.RFC3339)
}

func quantityOrEmpty(q resource.Quantity) string {
	if q.IsZero() {
		return ""
	}
	return q.String()
}

// percentOf returns used/total as a whole percentage (0 when total is unknown).
func percentOf(used, total resource.Quantity) int {
	t := total.AsApproximateFloat64()
	if t <= 0 {
		return 0
	}
	return int(math.Round(used.AsApproximateFloat64() / t * 100))
}

func nodeAddresses(addrs []corev1.NodeAddress) []gin.H {
	out := make([]gin.H, 0, len(addrs))
	for _, a := range addrs {
		out = append(out, gin.H{"type": string(a.Type), "address": a.Address})
	}
	return out
}

// nodeYAML renders the Node object like `kubectl get node -o yaml`, without
// managedFields (noise) and without the image list (can be thousands of lines;
// the images are shown separately). Nodes hold no Secret data.
func nodeYAML(node *corev1.Node) string {
	n := node.DeepCopy()
	n.ManagedFields = nil
	n.Status.Images = nil
	n.APIVersion, n.Kind = "v1", "Node"
	b, err := yaml.Marshal(n)
	if err != nil {
		return ""
	}
	return string(b)
}
