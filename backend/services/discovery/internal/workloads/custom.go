package workloads

import (
	"context"
	"fmt"
	"sort"
	"strings"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/client-go/discovery"
	"k8s.io/client-go/dynamic"
)

// Resources that only exist when a CRD is installed (Gateway API) or that
// need API discovery (CRDs, cluster version). If the CRD is missing the API
// reports Installed=false instead of an error, so the UI can say so plainly.

// GatewayKinds maps the page kind to its Gateway API resource.
var GatewayKinds = map[string]schema.GroupVersionResource{
	"gateways":   {Group: "gateway.networking.k8s.io", Version: "v1", Resource: "gateways"},
	"httproutes": {Group: "gateway.networking.k8s.io", Version: "v1", Resource: "httproutes"},
	"grpcroutes": {Group: "gateway.networking.k8s.io", Version: "v1", Resource: "grpcroutes"},
	"tcproutes":  {Group: "gateway.networking.k8s.io", Version: "v1alpha2", Resource: "tcproutes"},
}

// CustomResult is returned for CRD-backed kinds.
type CustomResult struct {
	Installed bool   `json:"installed"`
	Items     []Item `json:"items"`
	Message   string `json:"message,omitempty"`
}

// ListGateway lists one Gateway API kind via the dynamic client.
func ListGateway(ctx context.Context, dc dynamic.Interface, kind, namespace string) (CustomResult, error) {
	gvr, ok := GatewayKinds[kind]
	if !ok {
		return CustomResult{}, fmt.Errorf("unsupported kind %q", kind)
	}
	l, err := dc.Resource(gvr).Namespace(namespace).List(ctx, metav1.ListOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) || strings.Contains(err.Error(), "the server could not find the requested resource") {
			return CustomResult{Installed: false, Items: []Item{}, Message: "Gateway API CRDs are not installed in this cluster."}, nil
		}
		return CustomResult{}, err
	}
	out := make([]Item, 0, len(l.Items))
	for _, u := range l.Items {
		out = append(out, gatewayItem(kind, u))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Namespace+out[i].Name < out[j].Namespace+out[j].Name })
	return CustomResult{Installed: true, Items: out}, nil
}

func gatewayItem(kind string, u unstructured.Unstructured) Item {
	created := u.GetCreationTimestamp().Time
	it := Item{Kind: u.GetKind(), Name: u.GetName(), Namespace: u.GetNamespace(), Age: age(created), CreatedAt: created}

	if kind == "gateways" {
		class, _, _ := unstructured.NestedString(u.Object, "spec", "gatewayClassName")
		listeners, _, _ := unstructured.NestedSlice(u.Object, "spec", "listeners")
		var ls []string
		for _, l := range listeners {
			if m, ok := l.(map[string]interface{}); ok {
				ls = append(ls, fmt.Sprintf("%v:%v", m["protocol"], m["port"]))
			}
		}
		it.Status = conditionStatus(u, "Programmed")
		it.Detail = strings.TrimPrefix(fmt.Sprintf("class %s · %s", class, strings.Join(ls, ", ")), "class  · ")
		return it
	}

	// Routes: hostnames + parent gateways; status from the first parent's Accepted condition.
	hosts, _, _ := unstructured.NestedStringSlice(u.Object, "spec", "hostnames")
	parents, _, _ := unstructured.NestedSlice(u.Object, "spec", "parentRefs")
	var ps []string
	for _, p := range parents {
		if m, ok := p.(map[string]interface{}); ok {
			ps = append(ps, fmt.Sprintf("%v", m["name"]))
		}
	}
	it.Status = routeAccepted(u)
	it.Detail = strings.Trim(fmt.Sprintf("%s · via %s", strings.Join(hosts, ", "), strings.Join(ps, ", ")), " ·")
	return it
}

func conditionStatus(u unstructured.Unstructured, condType string) string {
	conds, _, _ := unstructured.NestedSlice(u.Object, "status", "conditions")
	for _, c := range conds {
		m, ok := c.(map[string]interface{})
		if ok && m["type"] == condType {
			if m["status"] == "True" {
				return "Ready"
			}
			return fmt.Sprintf("%v", m["reason"])
		}
	}
	return "Unknown"
}

func routeAccepted(u unstructured.Unstructured) string {
	parents, _, _ := unstructured.NestedSlice(u.Object, "status", "parents")
	for _, p := range parents {
		m, ok := p.(map[string]interface{})
		if !ok {
			continue
		}
		conds, _ := m["conditions"].([]interface{})
		for _, c := range conds {
			cm, ok := c.(map[string]interface{})
			if ok && cm["type"] == "Accepted" {
				if cm["status"] == "True" {
					return "Accepted"
				}
				return fmt.Sprintf("%v", cm["reason"])
			}
		}
	}
	return "Unknown"
}

// ListCRDs lists every custom resource type the cluster serves, grouped from
// API discovery (no extra RBAC needed beyond discovery itself).
func ListCRDs(dc discovery.DiscoveryInterface) ([]Item, error) {
	_, lists, err := dc.ServerGroupsAndResources()
	if err != nil && len(lists) == 0 {
		return nil, err
	}
	builtin := map[string]bool{
		"": true, "apps": true, "batch": true, "autoscaling": true, "policy": true, "networking.k8s.io": true,
		"rbac.authorization.k8s.io": true, "storage.k8s.io": true, "apiextensions.k8s.io": true,
		"admissionregistration.k8s.io": true, "apiregistration.k8s.io": true, "authentication.k8s.io": true,
		"authorization.k8s.io": true, "certificates.k8s.io": true, "coordination.k8s.io": true,
		"discovery.k8s.io": true, "events.k8s.io": true, "flowcontrol.apiserver.k8s.io": true,
		"node.k8s.io": true, "scheduling.k8s.io": true, "metrics.k8s.io": true, "resource.k8s.io": true,
		"internal.apiserver.k8s.io": true, "storagemigration.k8s.io": true,
	}
	var out []Item
	for _, l := range lists {
		gv, err := schema.ParseGroupVersion(l.GroupVersion)
		if err != nil || builtin[gv.Group] {
			continue
		}
		for _, r := range l.APIResources {
			if strings.Contains(r.Name, "/") {
				continue // subresources such as foo/status
			}
			scope := "Cluster"
			if r.Namespaced {
				scope = "Namespaced"
			}
			out = append(out, Item{Kind: r.Kind, Name: r.Name + "." + gv.Group, Status: scope, Detail: gv.Version + " · kind " + r.Kind})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return nonNil(out), nil
}

// ClusterVersion returns the API server version.
func ClusterVersion(dc discovery.DiscoveryInterface) (map[string]string, error) {
	v, err := dc.ServerVersion()
	if err != nil {
		return nil, err
	}
	return map[string]string{
		"git_version": v.GitVersion, "major": v.Major, "minor": v.Minor,
		"platform": v.Platform, "go_version": v.GoVersion, "build_date": v.BuildDate,
	}, nil
}
