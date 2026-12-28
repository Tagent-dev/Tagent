package workloads

import (
	"context"
	"testing"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func ptr[T any](v T) *T { return &v }

func meta(name, ns string) metav1.ObjectMeta {
	return metav1.ObjectMeta{Name: name, Namespace: ns, CreationTimestamp: metav1.NewTime(time.Now().Add(-3 * time.Hour))}
}

func TestListAllKinds(t *testing.T) {
	c := fake.NewSimpleClientset(
		&corev1.Namespace{ObjectMeta: meta("shop", ""), Status: corev1.NamespaceStatus{Phase: corev1.NamespaceActive}},
		&appsv1.StatefulSet{ObjectMeta: meta("db", "shop"), Spec: appsv1.StatefulSetSpec{Replicas: ptr(int32(3)), ServiceName: "db"}, Status: appsv1.StatefulSetStatus{ReadyReplicas: 2}},
		&appsv1.DaemonSet{ObjectMeta: meta("agent", "kube-system"), Status: appsv1.DaemonSetStatus{DesiredNumberScheduled: 4, NumberReady: 4, CurrentNumberScheduled: 4}},
		&appsv1.ReplicaSet{ObjectMeta: metav1.ObjectMeta{Name: "web-abc", Namespace: "shop", OwnerReferences: []metav1.OwnerReference{{Kind: "Deployment", Name: "web"}}},
			Spec: appsv1.ReplicaSetSpec{Replicas: ptr(int32(0))}},
		&batchv1.Job{ObjectMeta: meta("migrate", "shop"), Spec: batchv1.JobSpec{Completions: ptr(int32(1))}, Status: batchv1.JobStatus{Failed: 2}},
		&batchv1.CronJob{ObjectMeta: meta("backup", "shop"), Spec: batchv1.CronJobSpec{Schedule: "0 2 * * *", Suspend: ptr(true)}},
		&networkingv1.Ingress{ObjectMeta: meta("web", "shop"), Spec: networkingv1.IngressSpec{IngressClassName: ptr("nginx"), Rules: []networkingv1.IngressRule{{Host: "shop.example.com"}}}},
		&networkingv1.NetworkPolicy{ObjectMeta: meta("deny-all", "shop"), Spec: networkingv1.NetworkPolicySpec{PolicyTypes: []networkingv1.PolicyType{networkingv1.PolicyTypeIngress}}},
		&corev1.ConfigMap{ObjectMeta: meta("app-config", "shop"), Data: map[string]string{"a": "secret-value", "b": "2"}},
	)
	ctx := context.Background()

	want := map[string]struct{ name, status, detail string }{
		"namespaces":      {"shop", "Active", ""},
		"statefulsets":    {"db", "Progressing", "service: db"},
		"daemonsets":      {"agent", "Ready", "4 scheduled"},
		"replicasets":     {"web-abc", "Scaled to 0", "Deployment/web"},
		"jobs":            {"migrate", "Failed", "0 active · 2 failed"},
		"cronjobs":        {"backup", "Suspended", "0 2 * * * · never run"},
		"ingresses":       {"web", "Pending", "shop.example.com · class nginx"},
		"networkpolicies": {"deny-all", "Enforced", "Ingress"},
		"configmaps":      {"app-config", "Active", "2 keys"},
	}
	for kind, w := range want {
		items, err := List(ctx, c, kind, "")
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		if len(items) != 1 {
			t.Fatalf("%s: got %d items", kind, len(items))
		}
		it := items[0]
		if it.Name != w.name || it.Status != w.status || it.Detail != w.detail {
			t.Errorf("%s: got name=%q status=%q detail=%q, want %q %q %q", kind, it.Name, it.Status, it.Detail, w.name, w.status, w.detail)
		}
	}

	// Config map values must never leak.
	cms, _ := List(ctx, c, "configmaps", "")
	if cms[0].Labels != nil && cms[0].Labels["a"] == "secret-value" {
		t.Fatal("config map value leaked")
	}

	// Namespace filter.
	if items, _ := List(ctx, c, "daemonsets", "shop"); len(items) != 0 {
		t.Errorf("namespace filter: got %d daemonsets in shop", len(items))
	}

	// Unknown kind is rejected.
	if _, err := List(ctx, c, "secrets", ""); err == nil {
		t.Error("secrets should not be listable")
	}

	counts := Counts(ctx, c)
	if counts["jobs"] != 1 || counts["namespaces"] != 1 || len(counts) != len(Kinds)+len(CountedExtended) {
		t.Errorf("counts: %v", counts)
	}

	// Empty cluster returns [] (not nil) so JSON is an array.
	empty, _ := List(ctx, fake.NewSimpleClientset(), "jobs", "")
	if empty == nil {
		t.Error("expected empty slice, got nil")
	}
}
