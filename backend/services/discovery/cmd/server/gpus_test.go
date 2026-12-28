package main

import (
	"context"
	"testing"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func node(name string, gpus int64, labels map[string]string) *corev1.Node {
	n := &corev1.Node{ObjectMeta: metav1.ObjectMeta{Name: name, Labels: labels}}
	n.Status.Conditions = []corev1.NodeCondition{{Type: corev1.NodeReady, Status: corev1.ConditionTrue}}
	if gpus > 0 {
		q := *resource.NewQuantity(gpus, resource.DecimalSI)
		n.Status.Capacity = corev1.ResourceList{"nvidia.com/gpu": q}
		n.Status.Allocatable = corev1.ResourceList{"nvidia.com/gpu": q}
	}
	return n
}

func TestListGPUNodesOnlyReportsRealGPUs(t *testing.T) {
	client := fake.NewSimpleClientset(
		node("cpu-1", 0, nil),
		node("gpu-1", 4, map[string]string{"nvidia.com/gpu.product": "NVIDIA-A10G"}),
	)
	got, err := listGPUNodes(context.Background(), client)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Name != "gpu-1" || got[0].Capacity != 4 || got[0].Model != "NVIDIA-A10G" || !got[0].Ready {
		t.Fatalf("unexpected: %+v", got)
	}
}

func TestListGPUNodesEmptyCluster(t *testing.T) {
	got, err := listGPUNodes(context.Background(), fake.NewSimpleClientset(node("cpu-1", 0, nil)))
	if err != nil || len(got) != 0 {
		t.Fatalf("expected none, got %+v %v", got, err)
	}
}
