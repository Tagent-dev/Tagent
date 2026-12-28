package main

import (
	"context"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// gpuResources are the extended resources GPU device plugins advertise.
var gpuResources = []corev1.ResourceName{"nvidia.com/gpu", "amd.com/gpu", "gpu.intel.com/i915"}

// gpuModelLabels are labels set by NVIDIA GPU feature discovery and cloud providers.
var gpuModelLabels = []string{
	"nvidia.com/gpu.product",
	"cloud.google.com/gke-accelerator",
	"k8s.amazonaws.com/accelerator",
	"node.kubernetes.io/instance-type",
}

type gpuNode struct {
	Name        string `json:"name"`
	Resource    string `json:"resource"`
	Capacity    int64  `json:"capacity"`
	Allocatable int64  `json:"allocatable"`
	Model       string `json:"model"`
	Ready       bool   `json:"ready"`
}

// listGPUNodes reads GPU counts from node status. It reports only what the
// Kubernetes API states; it never estimates utilization.
func listGPUNodes(ctx context.Context, client kubernetes.Interface) ([]gpuNode, error) {
	nodes, err := client.CoreV1().Nodes().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	out := []gpuNode{}
	for _, n := range nodes.Items {
		for _, res := range gpuResources {
			capQ, ok := n.Status.Capacity[res]
			if !ok || capQ.Value() == 0 {
				continue
			}
			alloc := n.Status.Allocatable[res]
			model := ""
			for _, l := range gpuModelLabels {
				if v := strings.TrimSpace(n.Labels[l]); v != "" {
					model = v
					break
				}
			}
			ready := false
			for _, c := range n.Status.Conditions {
				if c.Type == corev1.NodeReady && c.Status == corev1.ConditionTrue {
					ready = true
				}
			}
			out = append(out, gpuNode{Name: n.Name, Resource: string(res), Capacity: capQ.Value(), Allocatable: alloc.Value(), Model: model, Ready: ready})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

func gpuHandler(client kubernetes.Interface) gin.HandlerFunc {
	return func(c *gin.Context) {
		nodes, err := listGPUNodes(c.Request.Context(), client)
		if err != nil {
			c.JSON(502, gin.H{"error": "could not read nodes from the Kubernetes API"})
			return
		}
		var total int64
		for _, n := range nodes {
			total += n.Capacity
		}
		c.JSON(200, gin.H{"nodes": nodes, "gpu_nodes": len(nodes), "total_gpus": total})
	}
}
