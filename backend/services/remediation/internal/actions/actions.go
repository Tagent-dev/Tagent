// Package actions performs remediation against a Kubernetes cluster.
//
// Every action goes through the same steps: safety checks, then either a dry-run
// preview built from real cluster state or the change itself, then a read-back to
// confirm the cluster now looks the way the action intended. Nothing is invented:
// a preview names the real objects it would touch.
package actions

import (
	"context"
	"fmt"
	"sort"
	"strconv"
	"strings"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	policyv1 "k8s.io/api/policy/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// Supported action names.
const (
	RestartPod         = "restart-pod"
	ScaleDeployment    = "scale-deployment"
	RollbackDeployment = "rollback-deployment"
	CordonNode         = "cordon-node"
	UncordonNode       = "uncordon-node"
	DrainNode          = "drain-node"
)

// Names lists every supported action.
var Names = []string{RestartPod, ScaleDeployment, RollbackDeployment, CordonNode, UncordonNode, DrainNode}

// Outcome statuses.
const (
	StatusSuccess = "success"
	StatusDryRun  = "dry-run"
	StatusBlocked = "blocked"
	StatusFailed  = "failed"
	StatusUnknown = "unknown-action"
)

// Request describes one action. For node actions Target is the node name and
// Namespace is ignored (the API still requires a value; use "cluster").
type Request struct {
	Action    string
	Namespace string
	Target    string
	Replicas  *int32 // scale-deployment: desired count. Default is current + 1.
	Force     bool   // allow bare pods, scale to zero, and similar guarded cases
}

// Outcome is the result of Run.
type Outcome struct {
	Status   string
	Message  string
	Verified bool     // the read-back after the change matched the intent
	Details  []string // objects touched or that would be touched
}

// Executor runs actions. Protected namespaces are never modified.
type Executor struct {
	Client      kubernetes.Interface
	Protected   map[string]bool
	MaxReplicas int32 // upper bound for scale-deployment (default 50)
}

// Run executes req, or only previews it when dryRun is true.
func (e *Executor) Run(ctx context.Context, req Request, dryRun bool) Outcome {
	switch req.Action {
	case RestartPod:
		return e.restartPod(ctx, req, dryRun)
	case ScaleDeployment:
		return e.scale(ctx, req, dryRun)
	case RollbackDeployment:
		return e.rollback(ctx, req, dryRun)
	case CordonNode:
		return e.setCordon(ctx, req, true, dryRun)
	case UncordonNode:
		return e.setCordon(ctx, req, false, dryRun)
	case DrainNode:
		return e.drain(ctx, req, dryRun)
	}
	return Outcome{Status: StatusUnknown, Message: "Supported actions: " + strings.Join(Names, ", ")}
}

func blocked(format string, a ...any) Outcome {
	return Outcome{Status: StatusBlocked, Message: fmt.Sprintf(format, a...)}
}

func failed(err error) Outcome { return Outcome{Status: StatusFailed, Message: err.Error()} }

func (e *Executor) isProtected(ns string) bool { return e.Protected[ns] }

// ----- restart-pod -----

func (e *Executor) restartPod(ctx context.Context, r Request, dryRun bool) Outcome {
	if e.isProtected(r.Namespace) {
		return blocked("namespace %s is protected; Tagent will not modify it", r.Namespace)
	}
	pod, err := e.Client.CoreV1().Pods(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	if err != nil {
		return failed(err)
	}
	owner := metav1.GetControllerOf(pod)
	if owner == nil && !r.Force {
		return blocked("pod %s/%s has no controller, so deleting it would not bring it back", r.Namespace, r.Target)
	}
	ownerName := "none"
	if owner != nil {
		ownerName = owner.Kind + "/" + owner.Name
	}
	details := []string{fmt.Sprintf("pod %s/%s (owner %s)", r.Namespace, r.Target, ownerName)}
	if dryRun {
		return Outcome{Status: StatusDryRun, Message: fmt.Sprintf("Would delete pod %s/%s; %s would recreate it.", r.Namespace, r.Target, ownerName), Details: details}
	}
	uid := pod.UID
	if err := e.Client.CoreV1().Pods(r.Namespace).Delete(ctx, r.Target, metav1.DeleteOptions{Preconditions: &metav1.Preconditions{UID: &uid}}); err != nil {
		return failed(err)
	}
	after, err := e.Client.CoreV1().Pods(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	verified := apierrors.IsNotFound(err) || (err == nil && after.UID != uid) || (err == nil && after.DeletionTimestamp != nil)
	return Outcome{Status: StatusSuccess, Verified: verified, Details: details,
		Message: fmt.Sprintf("Deleted pod %s/%s; %s will recreate it.", r.Namespace, r.Target, ownerName)}
}

// ----- scale-deployment -----

func (e *Executor) scale(ctx context.Context, r Request, dryRun bool) Outcome {
	if e.isProtected(r.Namespace) {
		return blocked("namespace %s is protected; Tagent will not modify it", r.Namespace)
	}
	dep, err := e.Client.AppsV1().Deployments(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	if err != nil {
		return failed(err)
	}
	current := int32(1)
	if dep.Spec.Replicas != nil {
		current = *dep.Spec.Replicas
	}
	want := current + 1
	if r.Replicas != nil {
		want = *r.Replicas
	}
	max := e.MaxReplicas
	if max <= 0 {
		max = 50
	}
	switch {
	case want < 0:
		return blocked("replicas cannot be negative")
	case want == 0 && !r.Force:
		return blocked("scaling %s/%s to zero stops the service; repeat with force to confirm", r.Namespace, r.Target)
	case want > max:
		return blocked("%d replicas is above the safety limit of %d", want, max)
	case want == current:
		return Outcome{Status: StatusSuccess, Verified: true, Message: fmt.Sprintf("%s/%s already has %d replicas.", r.Namespace, r.Target, current)}
	}
	details := []string{fmt.Sprintf("deployment %s/%s: %d -> %d replicas", r.Namespace, r.Target, current, want)}
	if dryRun {
		return Outcome{Status: StatusDryRun, Message: "Would scale " + details[0][len("deployment "):], Details: details}
	}
	dep.Spec.Replicas = &want
	if _, err := e.Client.AppsV1().Deployments(r.Namespace).Update(ctx, dep, metav1.UpdateOptions{}); err != nil {
		return failed(err)
	}
	after, err := e.Client.AppsV1().Deployments(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	verified := err == nil && after.Spec.Replicas != nil && *after.Spec.Replicas == want
	return Outcome{Status: StatusSuccess, Verified: verified, Details: details,
		Message: fmt.Sprintf("Scaled %s/%s from %d to %d replicas.", r.Namespace, r.Target, current, want)}
}

// ----- rollback-deployment -----

const revisionAnnotation = "deployment.kubernetes.io/revision"

func revisionOf(o metav1.Object) int {
	n, _ := strconv.Atoi(o.GetAnnotations()[revisionAnnotation])
	return n
}

func (e *Executor) rollback(ctx context.Context, r Request, dryRun bool) Outcome {
	if e.isProtected(r.Namespace) {
		return blocked("namespace %s is protected; Tagent will not modify it", r.Namespace)
	}
	dep, err := e.Client.AppsV1().Deployments(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	if err != nil {
		return failed(err)
	}
	sel, err := metav1.LabelSelectorAsSelector(dep.Spec.Selector)
	if err != nil {
		return failed(err)
	}
	list, err := e.Client.AppsV1().ReplicaSets(r.Namespace).List(ctx, metav1.ListOptions{LabelSelector: sel.String()})
	if err != nil {
		return failed(err)
	}
	current := revisionOf(dep)
	var owned []appsv1.ReplicaSet
	for _, rs := range list.Items {
		if c := metav1.GetControllerOf(&rs); c != nil && c.UID == dep.UID {
			owned = append(owned, rs)
		}
	}
	sort.Slice(owned, func(i, j int) bool { return revisionOf(&owned[i]) > revisionOf(&owned[j]) })
	var prev *appsv1.ReplicaSet
	for i := range owned {
		if revisionOf(&owned[i]) < current {
			prev = &owned[i]
			break
		}
	}
	if prev == nil {
		return blocked("deployment %s/%s has no earlier revision to roll back to", r.Namespace, r.Target)
	}
	details := []string{fmt.Sprintf("deployment %s/%s: revision %d -> %d (ReplicaSet %s)", r.Namespace, r.Target, current, revisionOf(prev), prev.Name)}
	if dryRun {
		return Outcome{Status: StatusDryRun, Message: fmt.Sprintf("Would roll %s/%s back to revision %d.", r.Namespace, r.Target, revisionOf(prev)), Details: details}
	}
	tmpl := prev.Spec.Template.DeepCopy()
	delete(tmpl.Labels, "pod-template-hash")
	dep.Spec.Template = *tmpl
	if _, err := e.Client.AppsV1().Deployments(r.Namespace).Update(ctx, dep, metav1.UpdateOptions{}); err != nil {
		return failed(err)
	}
	after, err := e.Client.AppsV1().Deployments(r.Namespace).Get(ctx, r.Target, metav1.GetOptions{})
	verified := err == nil && sameImages(after.Spec.Template.Spec.Containers, prev.Spec.Template.Spec.Containers)
	return Outcome{Status: StatusSuccess, Verified: verified, Details: details,
		Message: fmt.Sprintf("Rolled %s/%s back to revision %d. Kubernetes is replacing the pods.", r.Namespace, r.Target, revisionOf(prev))}
}

func sameImages(a, b []corev1.Container) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Name != b[i].Name || a[i].Image != b[i].Image {
			return false
		}
	}
	return true
}

// ----- cordon / uncordon -----

func (e *Executor) schedulableOthers(ctx context.Context, name string) (int, error) {
	nodes, err := e.Client.CoreV1().Nodes().List(ctx, metav1.ListOptions{})
	if err != nil {
		return 0, err
	}
	n := 0
	for _, node := range nodes.Items {
		if node.Name != name && !node.Spec.Unschedulable {
			n++
		}
	}
	return n, nil
}

func (e *Executor) setCordon(ctx context.Context, r Request, cordon, dryRun bool) Outcome {
	node, err := e.Client.CoreV1().Nodes().Get(ctx, r.Target, metav1.GetOptions{})
	if err != nil {
		return failed(err)
	}
	verb := "uncordon"
	if cordon {
		verb = "cordon"
		others, err := e.schedulableOthers(ctx, node.Name)
		if err != nil {
			return failed(err)
		}
		if others == 0 && !r.Force {
			return blocked("node %s is the only schedulable node; cordoning it would stop all new pods", node.Name)
		}
	}
	if node.Spec.Unschedulable == cordon {
		return Outcome{Status: StatusSuccess, Verified: true, Message: fmt.Sprintf("Node %s is already %sed.", node.Name, verb)}
	}
	details := []string{"node " + node.Name}
	if dryRun {
		return Outcome{Status: StatusDryRun, Message: fmt.Sprintf("Would %s node %s.", verb, node.Name), Details: details}
	}
	node.Spec.Unschedulable = cordon
	if _, err := e.Client.CoreV1().Nodes().Update(ctx, node, metav1.UpdateOptions{}); err != nil {
		return failed(err)
	}
	after, err := e.Client.CoreV1().Nodes().Get(ctx, r.Target, metav1.GetOptions{})
	return Outcome{Status: StatusSuccess, Verified: err == nil && after.Spec.Unschedulable == cordon, Details: details,
		Message: fmt.Sprintf("Node %s is now %sed.", node.Name, verb)}
}

// ----- drain-node -----

// drainable splits the pods on a node into those that will be evicted and those
// that are skipped, with a reason for each skipped pod.
func (e *Executor) drainable(ctx context.Context, node string, force bool) (evict []corev1.Pod, skipped []string, problems []string, err error) {
	pods, err := e.Client.CoreV1().Pods("").List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, nil, nil, err
	}
	for _, p := range pods.Items {
		if p.Spec.NodeName != node {
			continue
		}
		name := p.Namespace + "/" + p.Name
		owner := metav1.GetControllerOf(&p)
		switch {
		case p.Status.Phase == corev1.PodSucceeded || p.Status.Phase == corev1.PodFailed:
			skipped = append(skipped, name+" (already finished)")
		case p.Annotations[corev1.MirrorPodAnnotationKey] != "":
			skipped = append(skipped, name+" (static pod)")
		case owner != nil && owner.Kind == "DaemonSet":
			skipped = append(skipped, name+" (DaemonSet pod)")
		case e.isProtected(p.Namespace):
			skipped = append(skipped, name+" (protected namespace)")
		case owner == nil && !force:
			problems = append(problems, name+" has no controller and would not be rescheduled")
		default:
			evict = append(evict, p)
		}
	}
	return evict, skipped, problems, nil
}

func (e *Executor) drain(ctx context.Context, r Request, dryRun bool) Outcome {
	node, err := e.Client.CoreV1().Nodes().Get(ctx, r.Target, metav1.GetOptions{})
	if err != nil {
		return failed(err)
	}
	others, err := e.schedulableOthers(ctx, node.Name)
	if err != nil {
		return failed(err)
	}
	if others == 0 && !r.Force {
		return blocked("node %s is the only schedulable node; draining it would leave nowhere to run the pods", node.Name)
	}
	evict, skipped, problems, err := e.drainable(ctx, node.Name, r.Force)
	if err != nil {
		return failed(err)
	}
	if len(problems) > 0 {
		return Outcome{Status: StatusBlocked, Details: problems,
			Message: fmt.Sprintf("Drain of %s refused: %s. Repeat with force to evict them anyway.", node.Name, strings.Join(problems, "; "))}
	}
	details := make([]string, 0, len(evict))
	for _, p := range evict {
		details = append(details, "evict "+p.Namespace+"/"+p.Name)
	}
	summary := fmt.Sprintf("%d pod(s) to evict from %s, %d skipped", len(evict), node.Name, len(skipped))
	if len(skipped) > 0 {
		summary += " (" + strings.Join(skipped, ", ") + ")"
	}
	if dryRun {
		return Outcome{Status: StatusDryRun, Message: "Would cordon and drain: " + summary + ".", Details: details}
	}

	if !node.Spec.Unschedulable {
		node.Spec.Unschedulable = true
		if _, err := e.Client.CoreV1().Nodes().Update(ctx, node, metav1.UpdateOptions{}); err != nil {
			return failed(err)
		}
	}
	var evicted int
	var refused []string
	for _, p := range evict {
		ev := &policyv1.Eviction{ObjectMeta: metav1.ObjectMeta{Name: p.Name, Namespace: p.Namespace}}
		if err := e.Client.CoreV1().Pods(p.Namespace).EvictV1(ctx, ev); err != nil {
			if apierrors.IsTooManyRequests(err) {
				refused = append(refused, p.Namespace+"/"+p.Name+" (blocked by a PodDisruptionBudget)")
			} else if !apierrors.IsNotFound(err) {
				refused = append(refused, p.Namespace+"/"+p.Name+": "+err.Error())
			}
			continue
		}
		evicted++
	}
	after, err := e.Client.CoreV1().Nodes().Get(ctx, r.Target, metav1.GetOptions{})
	verified := err == nil && after.Spec.Unschedulable && len(refused) == 0
	out := Outcome{Status: StatusSuccess, Verified: verified, Details: details,
		Message: fmt.Sprintf("Node %s cordoned; evicted %d of %d pod(s).", node.Name, evicted, len(evict))}
	if len(refused) > 0 {
		out.Status = StatusFailed
		out.Message += " Not evicted: " + strings.Join(refused, "; ") + "."
	}
	return out
}
