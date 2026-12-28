// Package workloads lists Kubernetes resources beyond the core scanner
// (namespaces, replica/stateful/daemon sets, jobs, cron jobs, ingresses,
// network policies, config maps). Read-only; RBAC for all of these is already
// granted by the Helm chart's discovery ClusterRole.
package workloads

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// Item is one resource row. Status is a short human summary; Ready/Desired
// are set for kinds that have replica counts. Fields are never invented: a
// value that the API does not provide is left empty.
type Item struct {
	Kind      string            `json:"kind"`
	Name      string            `json:"name"`
	Namespace string            `json:"namespace"`
	Status    string            `json:"status"`
	Ready     *int32            `json:"ready,omitempty"`
	Desired   *int32            `json:"desired,omitempty"`
	Detail    string            `json:"detail"`
	Age       string            `json:"age"`
	CreatedAt time.Time         `json:"created_at"`
	Labels    map[string]string `json:"labels,omitempty"`
}

// Kinds supported by List. CoreKinds are counted for the sidebar; the
// extended kinds (extended.go) are listed on demand only.
var Kinds = []string{
	"namespaces", "replicasets", "statefulsets", "daemonsets", "jobs", "cronjobs",
	"ingresses", "networkpolicies", "configmaps",
}

// ExtendedKinds are served by listExtended.
var ExtendedKinds = []string{
	"events", "resourcequotas", "limitranges", "controlplane", "clusterhealth",
	"pdbs", "containers", "history",
	"endpoints", "endpointslices", "loadbalancers",
	"serviceaccounts", "roles", "rolebindings", "clusterroles", "clusterrolebindings", "admissionwebhooks", "podsecurity",
	"persistentvolumes", "persistentvolumeclaims", "storageclasses", "volumeattachments", "csidrivers",
	"problempods", "nodepools",
}

// CountedExtended are cheap enough to count for the sidebar.
var CountedExtended = []string{
	"resourcequotas", "limitranges", "pdbs", "endpoints", "loadbalancers", "serviceaccounts",
	"persistentvolumes", "persistentvolumeclaims", "storageclasses", "problempods", "nodepools",
}

func supported(kind string) bool {
	for _, k := range Kinds {
		if k == kind {
			return true
		}
	}
	return false
}

func isExtended(kind string) bool {
	for _, k := range ExtendedKinds {
		if k == kind {
			return true
		}
	}
	return false
}

func age(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	d := time.Since(t)
	switch {
	case d < time.Hour:
		return fmt.Sprintf("%dm", int(d.Minutes()))
	case d < 48*time.Hour:
		return fmt.Sprintf("%dh", int(d.Hours()))
	default:
		return fmt.Sprintf("%dd", int(d.Hours()/24))
	}
}

func i32(v int32) *int32 { return &v }

// List returns resources of one kind, optionally in one namespace ("" = all).
func List(ctx context.Context, c kubernetes.Interface, kind, namespace string) ([]Item, error) {
	if isExtended(kind) {
		return listExtended(ctx, c, kind, namespace)
	}
	if !supported(kind) {
		return nil, fmt.Errorf("unsupported kind %q", kind)
	}
	opts := metav1.ListOptions{}
	var out []Item

	switch kind {
	case "namespaces":
		l, err := c.CoreV1().Namespaces().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, n := range l.Items {
			out = append(out, Item{Kind: "Namespace", Name: n.Name, Status: string(n.Status.Phase),
				Age: age(n.CreationTimestamp.Time), CreatedAt: n.CreationTimestamp.Time, Labels: n.Labels})
		}

	case "replicasets":
		l, err := c.AppsV1().ReplicaSets(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, r := range l.Items {
			desired := int32(0)
			if r.Spec.Replicas != nil {
				desired = *r.Spec.Replicas
			}
			owner := ""
			if len(r.OwnerReferences) > 0 {
				owner = r.OwnerReferences[0].Kind + "/" + r.OwnerReferences[0].Name
			}
			out = append(out, Item{Kind: "ReplicaSet", Name: r.Name, Namespace: r.Namespace,
				Status: readyStatus(r.Status.ReadyReplicas, desired), Ready: i32(r.Status.ReadyReplicas), Desired: i32(desired),
				Detail: owner, Age: age(r.CreationTimestamp.Time), CreatedAt: r.CreationTimestamp.Time})
		}

	case "statefulsets":
		l, err := c.AppsV1().StatefulSets(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, s := range l.Items {
			desired := int32(0)
			if s.Spec.Replicas != nil {
				desired = *s.Spec.Replicas
			}
			out = append(out, Item{Kind: "StatefulSet", Name: s.Name, Namespace: s.Namespace,
				Status: readyStatus(s.Status.ReadyReplicas, desired), Ready: i32(s.Status.ReadyReplicas), Desired: i32(desired),
				Detail: "service: " + s.Spec.ServiceName, Age: age(s.CreationTimestamp.Time), CreatedAt: s.CreationTimestamp.Time})
		}

	case "daemonsets":
		l, err := c.AppsV1().DaemonSets(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, d := range l.Items {
			out = append(out, Item{Kind: "DaemonSet", Name: d.Name, Namespace: d.Namespace,
				Status: readyStatus(d.Status.NumberReady, d.Status.DesiredNumberScheduled),
				Ready:  i32(d.Status.NumberReady), Desired: i32(d.Status.DesiredNumberScheduled),
				Detail: fmt.Sprintf("%d scheduled", d.Status.CurrentNumberScheduled), Age: age(d.CreationTimestamp.Time), CreatedAt: d.CreationTimestamp.Time})
		}

	case "jobs":
		l, err := c.BatchV1().Jobs(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, j := range l.Items {
			status := "Running"
			switch {
			case j.Status.Failed > 0 && j.Status.Active == 0:
				status = "Failed"
			case j.Status.CompletionTime != nil:
				status = "Complete"
			case j.Status.Active == 0:
				status = "Pending"
			}
			completions := int32(1)
			if j.Spec.Completions != nil {
				completions = *j.Spec.Completions
			}
			out = append(out, Item{Kind: "Job", Name: j.Name, Namespace: j.Namespace, Status: status,
				Ready: i32(j.Status.Succeeded), Desired: i32(completions),
				Detail: fmt.Sprintf("%d active · %d failed", j.Status.Active, j.Status.Failed),
				Age:    age(j.CreationTimestamp.Time), CreatedAt: j.CreationTimestamp.Time})
		}

	case "cronjobs":
		l, err := c.BatchV1().CronJobs(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, cj := range l.Items {
			status := "Active"
			if cj.Spec.Suspend != nil && *cj.Spec.Suspend {
				status = "Suspended"
			}
			last := "never run"
			if cj.Status.LastScheduleTime != nil {
				last = "last run " + age(cj.Status.LastScheduleTime.Time) + " ago"
			}
			out = append(out, Item{Kind: "CronJob", Name: cj.Name, Namespace: cj.Namespace, Status: status,
				Detail: cj.Spec.Schedule + " · " + last, Age: age(cj.CreationTimestamp.Time), CreatedAt: cj.CreationTimestamp.Time})
		}

	case "ingresses":
		l, err := c.NetworkingV1().Ingresses(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, ing := range l.Items {
			var hosts []string
			for _, r := range ing.Spec.Rules {
				if r.Host != "" {
					hosts = append(hosts, r.Host)
				}
			}
			class := ""
			if ing.Spec.IngressClassName != nil {
				class = *ing.Spec.IngressClassName
			}
			status := "Pending"
			if len(ing.Status.LoadBalancer.Ingress) > 0 {
				status = "Ready"
			}
			detail := strings.Join(hosts, ", ")
			if class != "" {
				detail = strings.TrimPrefix(detail+" · class "+class, " · ")
			}
			out = append(out, Item{Kind: "Ingress", Name: ing.Name, Namespace: ing.Namespace, Status: status,
				Detail: detail, Age: age(ing.CreationTimestamp.Time), CreatedAt: ing.CreationTimestamp.Time})
		}

	case "networkpolicies":
		l, err := c.NetworkingV1().NetworkPolicies(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, np := range l.Items {
			var types []string
			for _, t := range np.Spec.PolicyTypes {
				types = append(types, string(t))
			}
			out = append(out, Item{Kind: "NetworkPolicy", Name: np.Name, Namespace: np.Namespace, Status: "Enforced",
				Detail: strings.Join(types, " + "), Age: age(np.CreationTimestamp.Time), CreatedAt: np.CreationTimestamp.Time})
		}

	case "configmaps":
		l, err := c.CoreV1().ConfigMaps(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, cm := range l.Items {
			// Keys only. Values are never returned (they can hold sensitive config).
			out = append(out, Item{Kind: "ConfigMap", Name: cm.Name, Namespace: cm.Namespace, Status: "Active",
				Detail: fmt.Sprintf("%d keys", len(cm.Data)+len(cm.BinaryData)), Age: age(cm.CreationTimestamp.Time), CreatedAt: cm.CreationTimestamp.Time})
		}
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Namespace != out[j].Namespace {
			return out[i].Namespace < out[j].Namespace
		}
		return out[i].Name < out[j].Name
	})
	if out == nil {
		out = []Item{}
	}
	return out, nil
}

func readyStatus(ready, desired int32) string {
	switch {
	case desired == 0:
		return "Scaled to 0"
	case ready >= desired:
		return "Ready"
	case ready == 0:
		return "Not ready"
	default:
		return "Progressing"
	}
}

// Counts returns how many resources of each kind exist (cluster-wide).
// A kind whose list call fails is omitted, never reported as 0.
func Counts(ctx context.Context, c kubernetes.Interface) map[string]int {
	out := map[string]int{}
	for _, k := range append(append([]string{}, Kinds...), CountedExtended...) {
		items, err := List(ctx, c, k, "")
		if err == nil {
			out[k] = len(items)
		}
	}
	return out
}
