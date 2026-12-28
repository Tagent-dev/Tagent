package main

import (
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func TestPercentOf(t *testing.T) {
	if got := percentOf(resource.MustParse("500m"), resource.MustParse("2")); got != 25 {
		t.Fatalf("got %d, want 25", got)
	}
	if got := percentOf(resource.MustParse("1Gi"), resource.Quantity{}); got != 0 {
		t.Fatalf("unknown total should be 0, got %d", got)
	}
}

func TestNodeYAMLDropsNoise(t *testing.T) {
	n := &corev1.Node{
		ObjectMeta: metav1.ObjectMeta{Name: "worker-1", ManagedFields: []metav1.ManagedFieldsEntry{{Manager: "kubelet"}}},
		Status:     corev1.NodeStatus{Images: []corev1.ContainerImage{{Names: []string{"nginx:1.27"}}}},
	}
	y := nodeYAML(n)
	for _, want := range []string{"kind: Node", "apiVersion: v1", "name: worker-1"} {
		if !strings.Contains(y, want) {
			t.Fatalf("yaml missing %q:\n%s", want, y)
		}
	}
	if strings.Contains(y, "managedFields") || strings.Contains(y, "nginx:1.27") {
		t.Fatalf("yaml should omit managedFields and images:\n%s", y)
	}
	if len(n.ManagedFields) != 1 || len(n.Status.Images) != 1 {
		t.Fatal("nodeYAML must not mutate the original node")
	}
}
