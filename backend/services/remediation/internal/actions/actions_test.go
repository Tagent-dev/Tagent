package actions

import (
	"context"
	"strings"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes/fake"
)

func ptr[T any](v T) *T { return &v }

func owned(kind, name string) []metav1.OwnerReference {
	return []metav1.OwnerReference{{Kind: kind, Name: name, UID: types.UID(name + "-uid"), Controller: ptr(true)}}
}

func pod(ns, name, node string, owner []metav1.OwnerReference) *corev1.Pod {
	return &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{Namespace: ns, Name: name, UID: types.UID(name + "-pod-uid"), OwnerReferences: owner},
		Spec:       corev1.PodSpec{NodeName: node},
		Status:     corev1.PodStatus{Phase: corev1.PodRunning},
	}
}

func exec(objs ...runtime.Object) *Executor {
	return &Executor{Client: fake.NewSimpleClientset(objs...), Protected: map[string]bool{"kube-system": true}}
}

func run(e *Executor, r Request, dry bool) Outcome { return e.Run(context.Background(), r, dry) }

func TestRestartPodDryRunNamesRealOwnerAndChangesNothing(t *testing.T) {
	e := exec(pod("prod", "api-1", "n1", owned("ReplicaSet", "api-rs")))
	out := run(e, Request{Action: RestartPod, Namespace: "prod", Target: "api-1"}, true)
	if out.Status != StatusDryRun || !strings.Contains(out.Message, "ReplicaSet/api-rs") {
		t.Fatalf("unexpected preview: %+v", out)
	}
	if _, err := e.Client.CoreV1().Pods("prod").Get(context.Background(), "api-1", metav1.GetOptions{}); err != nil {
		t.Fatal("dry run must not delete the pod")
	}
}

func TestRestartPodDeletesAndVerifies(t *testing.T) {
	e := exec(pod("prod", "api-1", "n1", owned("ReplicaSet", "api-rs")))
	out := run(e, Request{Action: RestartPod, Namespace: "prod", Target: "api-1"}, false)
	if out.Status != StatusSuccess || !out.Verified {
		t.Fatalf("expected a verified success: %+v", out)
	}
}

func TestRestartPodRefusesBarePodAndProtectedNamespace(t *testing.T) {
	e := exec(pod("prod", "bare", "n1", nil), pod("kube-system", "dns", "n1", owned("ReplicaSet", "dns")))
	if out := run(e, Request{Action: RestartPod, Namespace: "prod", Target: "bare"}, false); out.Status != StatusBlocked {
		t.Fatalf("bare pod should be blocked: %+v", out)
	}
	if out := run(e, Request{Action: RestartPod, Namespace: "prod", Target: "bare", Force: true}, false); out.Status != StatusSuccess {
		t.Fatalf("force should allow a bare pod: %+v", out)
	}
	if out := run(e, Request{Action: RestartPod, Namespace: "kube-system", Target: "dns"}, false); out.Status != StatusBlocked {
		t.Fatalf("protected namespace must be blocked even with a controller: %+v", out)
	}
}

func deployment(ns, name string, replicas int32) *appsv1.Deployment {
	return &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Namespace: ns, Name: name, UID: types.UID(name + "-uid"), Annotations: map[string]string{revisionAnnotation: "3"}},
		Spec: appsv1.DeploymentSpec{
			Replicas: &replicas,
			Selector: &metav1.LabelSelector{MatchLabels: map[string]string{"app": name}},
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{"app": name}},
				Spec:       corev1.PodSpec{Containers: []corev1.Container{{Name: "c", Image: name + ":v3"}}},
			},
		},
	}
}

func TestScaleDefaultsToOneMoreAndVerifies(t *testing.T) {
	e := exec(deployment("prod", "api", 2))
	out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api"}, false)
	if out.Status != StatusSuccess || !out.Verified || !strings.Contains(out.Message, "from 2 to 3") {
		t.Fatalf("unexpected: %+v", out)
	}
}

func TestScaleGuards(t *testing.T) {
	e := exec(deployment("prod", "api", 2))
	if out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api", Replicas: ptr(int32(0))}, false); out.Status != StatusBlocked {
		t.Fatalf("scale to zero must need force: %+v", out)
	}
	if out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api", Replicas: ptr(int32(500))}, false); out.Status != StatusBlocked {
		t.Fatalf("above the cap must be blocked: %+v", out)
	}
	if out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api", Replicas: ptr(int32(-1))}, false); out.Status != StatusBlocked {
		t.Fatalf("negative must be blocked: %+v", out)
	}
	if out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api", Replicas: ptr(int32(0)), Force: true}, true); out.Status != StatusDryRun {
		t.Fatalf("force should allow a zero preview: %+v", out)
	}
	if out := run(e, Request{Action: ScaleDeployment, Namespace: "prod", Target: "api", Replicas: ptr(int32(2))}, false); out.Status != StatusSuccess || !strings.Contains(out.Message, "already") {
		t.Fatalf("no-op scale should say so: %+v", out)
	}
}

func replicaSet(dep *appsv1.Deployment, name, revision, image string) *appsv1.ReplicaSet {
	return &appsv1.ReplicaSet{
		ObjectMeta: metav1.ObjectMeta{
			Namespace: dep.Namespace, Name: name, Labels: map[string]string{"app": dep.Name},
			Annotations:     map[string]string{revisionAnnotation: revision},
			OwnerReferences: []metav1.OwnerReference{{Kind: "Deployment", Name: dep.Name, UID: dep.UID, Controller: ptr(true)}},
		},
		Spec: appsv1.ReplicaSetSpec{Template: corev1.PodTemplateSpec{
			ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{"app": dep.Name, "pod-template-hash": "x"}},
			Spec:       corev1.PodSpec{Containers: []corev1.Container{{Name: "c", Image: image}}},
		}},
	}
}

func TestRollbackPicksThePreviousRevision(t *testing.T) {
	dep := deployment("prod", "api", 2) // current revision 3, image api:v3
	e := exec(dep, replicaSet(dep, "rs3", "3", "api:v3"), replicaSet(dep, "rs2", "2", "api:v2"), replicaSet(dep, "rs1", "1", "api:v1"))

	preview := run(e, Request{Action: RollbackDeployment, Namespace: "prod", Target: "api"}, true)
	if preview.Status != StatusDryRun || !strings.Contains(preview.Message, "revision 2") {
		t.Fatalf("preview should target revision 2: %+v", preview)
	}
	out := run(e, Request{Action: RollbackDeployment, Namespace: "prod", Target: "api"}, false)
	if out.Status != StatusSuccess || !out.Verified {
		t.Fatalf("rollback should verify: %+v", out)
	}
	got, _ := e.Client.AppsV1().Deployments("prod").Get(context.Background(), "api", metav1.GetOptions{})
	if img := got.Spec.Template.Spec.Containers[0].Image; img != "api:v2" {
		t.Fatalf("image after rollback = %s, want api:v2", img)
	}
	if _, has := got.Spec.Template.Labels["pod-template-hash"]; has {
		t.Fatal("pod-template-hash must be stripped so the Deployment makes a new ReplicaSet")
	}
}

func TestRollbackWithNoHistoryIsBlocked(t *testing.T) {
	dep := deployment("prod", "api", 2)
	e := exec(dep, replicaSet(dep, "rs3", "3", "api:v3"))
	if out := run(e, Request{Action: RollbackDeployment, Namespace: "prod", Target: "api"}, false); out.Status != StatusBlocked {
		t.Fatalf("expected blocked: %+v", out)
	}
}

func node(name string, unschedulable bool) *corev1.Node {
	return &corev1.Node{ObjectMeta: metav1.ObjectMeta{Name: name}, Spec: corev1.NodeSpec{Unschedulable: unschedulable}}
}

func TestCordonAndUncordon(t *testing.T) {
	e := exec(node("n1", false), node("n2", false))
	if out := run(e, Request{Action: CordonNode, Target: "n1"}, false); out.Status != StatusSuccess || !out.Verified {
		t.Fatalf("cordon: %+v", out)
	}
	if out := run(e, Request{Action: CordonNode, Target: "n1"}, false); !strings.Contains(out.Message, "already") {
		t.Fatalf("second cordon should be a no-op: %+v", out)
	}
	if out := run(e, Request{Action: UncordonNode, Target: "n1"}, false); out.Status != StatusSuccess || !out.Verified {
		t.Fatalf("uncordon: %+v", out)
	}
}

func TestCordonRefusesTheLastSchedulableNode(t *testing.T) {
	e := exec(node("n1", false), node("n2", true))
	if out := run(e, Request{Action: CordonNode, Target: "n1"}, false); out.Status != StatusBlocked {
		t.Fatalf("expected blocked: %+v", out)
	}
	if out := run(e, Request{Action: CordonNode, Target: "n1", Force: true}, false); out.Status != StatusSuccess {
		t.Fatalf("force should override: %+v", out)
	}
}

func TestDrainPlansAndSkipsWhatItShould(t *testing.T) {
	ds := pod("prod", "agent", "n1", owned("DaemonSet", "agent"))
	static := pod("prod", "static", "n1", nil)
	static.Annotations = map[string]string{corev1.MirrorPodAnnotationKey: "x"}
	done := pod("prod", "job", "n1", owned("Job", "job"))
	done.Status.Phase = corev1.PodSucceeded
	prot := pod("kube-system", "dns", "n1", owned("ReplicaSet", "dns"))
	web := pod("prod", "web", "n1", owned("ReplicaSet", "web"))
	elsewhere := pod("prod", "other", "n2", owned("ReplicaSet", "other"))

	e := exec(node("n1", false), node("n2", false), ds, static, done, prot, web, elsewhere)
	out := run(e, Request{Action: DrainNode, Target: "n1"}, true)
	if out.Status != StatusDryRun {
		t.Fatalf("expected a preview: %+v", out)
	}
	if len(out.Details) != 1 || out.Details[0] != "evict prod/web" {
		t.Fatalf("only prod/web should be evicted, got %v", out.Details)
	}
	for _, want := range []string{"DaemonSet pod", "static pod", "already finished", "protected namespace"} {
		if !strings.Contains(out.Message, want) {
			t.Errorf("preview should explain skipped pods (%q): %s", want, out.Message)
		}
	}
}

func TestDrainRefusesBarePodsUnlessForced(t *testing.T) {
	bare := pod("prod", "bare", "n1", nil)
	e := exec(node("n1", false), node("n2", false), bare)
	out := run(e, Request{Action: DrainNode, Target: "n1"}, false)
	if out.Status != StatusBlocked || !strings.Contains(out.Message, "prod/bare") {
		t.Fatalf("bare pod must block the drain: %+v", out)
	}
	n, _ := e.Client.CoreV1().Nodes().Get(context.Background(), "n1", metav1.GetOptions{})
	if n.Spec.Unschedulable {
		t.Fatal("a refused drain must not cordon the node")
	}
}

func TestDrainCordonsAndEvicts(t *testing.T) {
	web := pod("prod", "web", "n1", owned("ReplicaSet", "web"))
	e := exec(node("n1", false), node("n2", false), web)
	out := run(e, Request{Action: DrainNode, Target: "n1"}, false)
	if out.Status != StatusSuccess || !out.Verified || !strings.Contains(out.Message, "evicted 1 of 1") {
		t.Fatalf("unexpected drain result: %+v", out)
	}
	n, _ := e.Client.CoreV1().Nodes().Get(context.Background(), "n1", metav1.GetOptions{})
	if !n.Spec.Unschedulable {
		t.Fatal("drain must cordon the node")
	}
}

func TestDrainRefusesTheOnlyNode(t *testing.T) {
	e := exec(node("n1", false))
	if out := run(e, Request{Action: DrainNode, Target: "n1"}, false); out.Status != StatusBlocked {
		t.Fatalf("expected blocked: %+v", out)
	}
}

func TestUnknownAction(t *testing.T) {
	out := run(exec(), Request{Action: "format-disk"}, false)
	if out.Status != StatusUnknown || !strings.Contains(out.Message, DrainNode) {
		t.Fatalf("unexpected: %+v", out)
	}
}
