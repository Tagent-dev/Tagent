package workloads

import (
	"context"
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
	policyv1 "k8s.io/api/policy/v1"
	rbacv1 "k8s.io/api/rbac/v1"
	storagev1 "k8s.io/api/storage/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/intstr"
	"k8s.io/client-go/kubernetes/fake"
)

func TestExtendedKinds(t *testing.T) {
	mi := intstr.FromInt32(2)
	c := fake.NewSimpleClientset(
		&corev1.ResourceQuota{ObjectMeta: meta("q", "shop"), Status: corev1.ResourceQuotaStatus{
			Hard: corev1.ResourceList{corev1.ResourcePods: resource.MustParse("10")},
			Used: corev1.ResourceList{corev1.ResourcePods: resource.MustParse("10")}}},
		&policyv1.PodDisruptionBudget{ObjectMeta: meta("web-pdb", "shop"), Spec: policyv1.PodDisruptionBudgetSpec{MinAvailable: &mi},
			Status: policyv1.PodDisruptionBudgetStatus{CurrentHealthy: 2, DesiredHealthy: 2, DisruptionsAllowed: 0}},
		&corev1.Service{ObjectMeta: meta("edge", "shop"), Spec: corev1.ServiceSpec{Type: corev1.ServiceTypeLoadBalancer,
			Ports: []corev1.ServicePort{{Port: 443, TargetPort: intstr.FromInt32(8443)}}}},
		&corev1.Service{ObjectMeta: meta("internal", "shop"), Spec: corev1.ServiceSpec{Type: corev1.ServiceTypeClusterIP}},
		&rbacv1.ClusterRole{ObjectMeta: meta("god", ""), Rules: []rbacv1.PolicyRule{{Verbs: []string{"*"}, Resources: []string{"*"}}}},
		&rbacv1.ClusterRole{ObjectMeta: meta("system:node", ""), Rules: []rbacv1.PolicyRule{{Verbs: []string{"get"}, Resources: []string{"nodes"}}}},
		&rbacv1.ClusterRoleBinding{ObjectMeta: meta("ops-admin", ""), RoleRef: rbacv1.RoleRef{Kind: "ClusterRole", Name: "cluster-admin"},
			Subjects: []rbacv1.Subject{{Kind: "User", Name: "alice"}, {Kind: "User", Name: "bob"}}},
		&corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: "secure", Labels: map[string]string{"pod-security.kubernetes.io/enforce": "restricted"}}},
		&storagev1.StorageClass{ObjectMeta: metav1.ObjectMeta{Name: "gp3", Annotations: map[string]string{"storageclass.kubernetes.io/is-default-class": "true"}}, Provisioner: "ebs.csi.aws.com"},
		&corev1.PersistentVolumeClaim{ObjectMeta: meta("data", "shop"), Status: corev1.PersistentVolumeClaimStatus{Phase: corev1.ClaimPending},
			Spec: corev1.PersistentVolumeClaimSpec{Resources: corev1.VolumeResourceRequirements{Requests: corev1.ResourceList{corev1.ResourceStorage: resource.MustParse("10Gi")}}}},
		// Problem pods.
		&corev1.Pod{ObjectMeta: meta("crash", "shop"), Status: corev1.PodStatus{Phase: corev1.PodRunning, ContainerStatuses: []corev1.ContainerStatus{{
			Name: "app", RestartCount: 7, State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "CrashLoopBackOff"}},
			LastTerminationState: corev1.ContainerState{Terminated: &corev1.ContainerStateTerminated{ExitCode: 1, Reason: "Error"}}}}}},
		&corev1.Pod{ObjectMeta: meta("oom", "shop"), Status: corev1.PodStatus{Phase: corev1.PodRunning, ContainerStatuses: []corev1.ContainerStatus{{
			Name: "app", RestartCount: 3, State: corev1.ContainerState{Running: &corev1.ContainerStateRunning{}},
			LastTerminationState: corev1.ContainerState{Terminated: &corev1.ContainerStateTerminated{ExitCode: 137, Reason: "OOMKilled"}}}}}},
		&corev1.Pod{ObjectMeta: meta("pull", "shop"), Status: corev1.PodStatus{Phase: corev1.PodPending, ContainerStatuses: []corev1.ContainerStatus{{
			Name: "app", Image: "bad:tag", State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "ImagePullBackOff", Message: "not found"}}}}}},
		&corev1.Pod{ObjectMeta: meta("stuck", "shop"), Status: corev1.PodStatus{Phase: corev1.PodPending, Conditions: []corev1.PodCondition{{
			Type: corev1.PodScheduled, Status: corev1.ConditionFalse, Reason: "Unschedulable", Message: "0/3 nodes: Insufficient cpu"}}}},
		&corev1.Pod{ObjectMeta: meta("ok", "shop"), Spec: corev1.PodSpec{InitContainers: []corev1.Container{{Name: "init", Image: "busybox"}}, Containers: []corev1.Container{{Name: "app", Image: "nginx"}}},
			Status: corev1.PodStatus{Phase: corev1.PodRunning, ContainerStatuses: []corev1.ContainerStatus{{Name: "app", State: corev1.ContainerState{Running: &corev1.ContainerStateRunning{}}}}}},
	)
	ctx := context.Background()
	get := func(kind string) []Item {
		t.Helper()
		items, err := List(ctx, c, kind, "")
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		return items
	}

	if q := get("resourcequotas"); len(q) != 1 || q[0].Status != "At limit" || !strings.Contains(q[0].Detail, "pods 10/10") {
		t.Errorf("resourcequotas: %+v", q)
	}
	if p := get("pdbs"); len(p) != 1 || p[0].Status != "No disruptions allowed" || !strings.Contains(p[0].Detail, "minAvailable 2") {
		t.Errorf("pdbs: %+v", p)
	}
	if lb := get("loadbalancers"); len(lb) != 1 || lb[0].Name != "edge" || lb[0].Status != "Pending" || !strings.Contains(lb[0].Detail, "443→8443") {
		t.Errorf("loadbalancers: %+v", lb)
	}
	if cr := get("clusterroles"); len(cr) != 1 || cr[0].Name != "god" || cr[0].Status != "Wildcard" {
		t.Errorf("clusterroles (system: roles hidden, wildcard flagged): %+v", cr)
	}
	if b := get("clusterrolebindings"); len(b) != 1 || b[0].Status != "cluster-admin" || !strings.Contains(b[0].Detail, "User/alice +1 more") {
		t.Errorf("clusterrolebindings: %+v", b)
	}
	ps := get("podsecurity")
	found := false
	for _, n := range ps {
		if n.Name == "secure" && n.Status == "Enforce: restricted" {
			found = true
		}
	}
	if !found {
		t.Errorf("podsecurity: %+v", ps)
	}
	if sc := get("storageclasses"); len(sc) != 1 || sc[0].Status != "Default" {
		t.Errorf("storageclasses: %+v", sc)
	}
	if pvc := get("persistentvolumeclaims"); len(pvc) != 1 || pvc[0].Status != "Pending" || !strings.HasPrefix(pvc[0].Detail, "10Gi") {
		t.Errorf("pvcs: %+v", pvc)
	}

	problems := map[string]string{}
	for _, it := range get("problempods") {
		problems[it.Name] = it.Status
	}
	want := map[string]string{"crash": "CrashLoopBackOff", "oom": "OOMKilled", "pull": "ImagePull error", "stuck": "Pending"}
	for name, st := range want {
		if problems[name] != st {
			t.Errorf("problempods %s: got %q want %q (all: %v)", name, problems[name], st, problems)
		}
	}
	if _, bad := problems["ok"]; bad {
		t.Error("healthy pod reported as a problem")
	}

	types := map[string]int{}
	for _, it := range get("containers") {
		types[it.Labels["type"]]++
	}
	if types["init"] != 1 || types["app"] != 1 { // only pod "ok" declares containers
		t.Errorf("containers by type: %v", types)
	}

	counts := Counts(ctx, c)
	if counts["problempods"] != 4 || counts["loadbalancers"] != 1 {
		t.Errorf("counts: %v", counts)
	}
}
