package workloads

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	corev1 "k8s.io/api/core/v1"
	rbacv1 "k8s.io/api/rbac/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// Extended read-only kinds (group A of the page wishlist). Same Item shape as
// the core kinds so the UI uses one table. Never returns secret values.

func listExtended(ctx context.Context, c kubernetes.Interface, kind, namespace string) ([]Item, error) {
	opts := metav1.ListOptions{}
	var out []Item

	switch kind {
	// ── Cluster ──────────────────────────────────────────────
	case "events":
		l, err := c.CoreV1().Events(namespace).List(ctx, metav1.ListOptions{Limit: 500})
		if err != nil {
			return nil, err
		}
		for _, e := range l.Items {
			t := e.LastTimestamp.Time
			if t.IsZero() {
				t = e.EventTime.Time
			}
			if t.IsZero() {
				t = e.CreationTimestamp.Time
			}
			out = append(out, Item{Kind: "Event", Name: e.InvolvedObject.Kind + "/" + e.InvolvedObject.Name, Namespace: e.Namespace,
				Status: e.Type, Detail: e.Reason + ": " + e.Message, Age: age(t), CreatedAt: t})
		}
		// Newest first.
		sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
		return nonNil(out), nil

	case "resourcequotas":
		l, err := c.CoreV1().ResourceQuotas(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, q := range l.Items {
			var parts []string
			status := "Within quota"
			for res, hard := range q.Status.Hard {
				used := q.Status.Used[res]
				parts = append(parts, fmt.Sprintf("%s %s/%s", res, used.String(), hard.String()))
				if hard.Cmp(used) <= 0 {
					status = "At limit"
				}
			}
			sort.Strings(parts)
			out = append(out, Item{Kind: "ResourceQuota", Name: q.Name, Namespace: q.Namespace, Status: status,
				Detail: strings.Join(parts, " · "), Age: age(q.CreationTimestamp.Time), CreatedAt: q.CreationTimestamp.Time})
		}

	case "limitranges":
		l, err := c.CoreV1().LimitRanges(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, lr := range l.Items {
			var parts []string
			for _, lim := range lr.Spec.Limits {
				if v, ok := lim.Default[corev1.ResourceMemory]; ok {
					parts = append(parts, fmt.Sprintf("%s default mem %s", lim.Type, v.String()))
				}
				if v, ok := lim.Default[corev1.ResourceCPU]; ok {
					parts = append(parts, fmt.Sprintf("%s default cpu %s", lim.Type, v.String()))
				}
				if v, ok := lim.Max[corev1.ResourceMemory]; ok {
					parts = append(parts, fmt.Sprintf("%s max mem %s", lim.Type, v.String()))
				}
			}
			out = append(out, Item{Kind: "LimitRange", Name: lr.Name, Namespace: lr.Namespace, Status: "Active",
				Detail: strings.Join(parts, " · "), Age: age(lr.CreationTimestamp.Time), CreatedAt: lr.CreationTimestamp.Time})
		}

	case "controlplane":
		// Control plane components run as pods in kube-system on most distributions.
		l, err := c.CoreV1().Pods("kube-system").List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, p := range l.Items {
			comp := p.Labels["component"]
			if comp == "" {
				comp = p.Labels["k8s-app"]
			}
			if comp == "" {
				continue
			}
			ready := int32(0)
			for _, cs := range p.Status.ContainerStatuses {
				if cs.Ready {
					ready++
				}
			}
			total := int32(len(p.Spec.Containers))
			out = append(out, Item{Kind: "Component", Name: p.Name, Namespace: p.Namespace,
				Status: readyStatus(ready, total), Ready: i32(ready), Desired: i32(total),
				Detail: comp + " · node " + p.Spec.NodeName, Age: age(p.CreationTimestamp.Time), CreatedAt: p.CreationTimestamp.Time})
		}

	case "clusterhealth":
		// One row per node condition that is not healthy, plus a Ready row per node.
		l, err := c.CoreV1().Nodes().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, n := range l.Items {
			for _, cond := range n.Status.Conditions {
				healthy := (cond.Type == corev1.NodeReady && cond.Status == corev1.ConditionTrue) ||
					(cond.Type != corev1.NodeReady && cond.Status == corev1.ConditionFalse)
				if cond.Type != corev1.NodeReady && healthy {
					continue // only surface Ready and problem conditions
				}
				status := "Healthy"
				if !healthy {
					status = "Problem"
				}
				t := cond.LastTransitionTime.Time
				out = append(out, Item{Kind: "NodeCondition", Name: n.Name, Status: status,
					Detail: fmt.Sprintf("%s=%s %s", cond.Type, cond.Status, strings.TrimSpace(cond.Message)), Age: age(t), CreatedAt: t})
			}
		}

	// ── Workloads ────────────────────────────────────────────
	case "pdbs":
		l, err := c.PolicyV1().PodDisruptionBudgets(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, p := range l.Items {
			rule := ""
			if p.Spec.MinAvailable != nil {
				rule = "minAvailable " + p.Spec.MinAvailable.String()
			} else if p.Spec.MaxUnavailable != nil {
				rule = "maxUnavailable " + p.Spec.MaxUnavailable.String()
			}
			status := "Healthy"
			if p.Status.DisruptionsAllowed == 0 {
				status = "No disruptions allowed"
			}
			out = append(out, Item{Kind: "PodDisruptionBudget", Name: p.Name, Namespace: p.Namespace, Status: status,
				Ready: i32(p.Status.CurrentHealthy), Desired: i32(p.Status.DesiredHealthy),
				Detail: fmt.Sprintf("%s · %d disruptions allowed", rule, p.Status.DisruptionsAllowed),
				Age:    age(p.CreationTimestamp.Time), CreatedAt: p.CreationTimestamp.Time})
		}

	case "containers":
		// One row per container across all pods (init, regular and ephemeral).
		l, err := c.CoreV1().Pods(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, p := range l.Items {
			status := map[string]corev1.ContainerStatus{}
			for _, cs := range append(append(p.Status.InitContainerStatuses, p.Status.ContainerStatuses...), p.Status.EphemeralContainerStatuses...) {
				status[cs.Name] = cs
			}
			add := func(name, image, typ string) {
				cs, ok := status[name]
				st := "Unknown"
				restarts := int32(0)
				if ok {
					restarts = cs.RestartCount
					switch {
					case cs.State.Running != nil:
						st = "Running"
					case cs.State.Waiting != nil:
						st = cs.State.Waiting.Reason
					case cs.State.Terminated != nil:
						st = cs.State.Terminated.Reason
					}
				}
				out = append(out, Item{Kind: typ, Name: p.Name + "/" + name, Namespace: p.Namespace, Status: st,
					Detail: fmt.Sprintf("%s · %s · %d restarts", typ, image, restarts),
					Age:    age(p.CreationTimestamp.Time), CreatedAt: p.CreationTimestamp.Time,
					Labels: map[string]string{"type": typ}})
			}
			for _, ct := range p.Spec.InitContainers {
				add(ct.Name, ct.Image, "init")
			}
			for _, ct := range p.Spec.Containers {
				add(ct.Name, ct.Image, "app")
			}
			for _, ct := range p.Spec.EphemeralContainers {
				add(ct.Name, ct.Image, "ephemeral")
			}
		}

	case "history":
		// Deployment revision history = its ReplicaSets, newest revision first.
		l, err := c.AppsV1().ReplicaSets(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, r := range l.Items {
			if len(r.OwnerReferences) == 0 || r.OwnerReferences[0].Kind != "Deployment" {
				continue
			}
			rev := r.Annotations["deployment.kubernetes.io/revision"]
			image := ""
			if len(r.Spec.Template.Spec.Containers) > 0 {
				image = r.Spec.Template.Spec.Containers[0].Image
			}
			desired := int32(0)
			if r.Spec.Replicas != nil {
				desired = *r.Spec.Replicas
			}
			status := "Previous revision"
			if desired > 0 {
				status = "Current revision"
			}
			out = append(out, Item{Kind: "Revision", Name: r.OwnerReferences[0].Name + " #" + rev, Namespace: r.Namespace, Status: status,
				Ready: i32(r.Status.ReadyReplicas), Desired: i32(desired), Detail: image,
				Age: age(r.CreationTimestamp.Time), CreatedAt: r.CreationTimestamp.Time})
		}
		sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
		return nonNil(out), nil

	// ── Network ──────────────────────────────────────────────
	case "endpoints":
		l, err := c.CoreV1().Endpoints(namespace).List(ctx, opts) //nolint:staticcheck // EndpointSlices are listed separately
		if err != nil {
			return nil, err
		}
		for _, e := range l.Items {
			ready, notReady := 0, 0
			var ports []string
			for _, s := range e.Subsets {
				ready += len(s.Addresses)
				notReady += len(s.NotReadyAddresses)
				for _, p := range s.Ports {
					ports = append(ports, fmt.Sprintf("%d/%s", p.Port, p.Protocol))
				}
			}
			status := "Ready"
			if ready == 0 {
				status = "No endpoints"
			}
			out = append(out, Item{Kind: "Endpoints", Name: e.Name, Namespace: e.Namespace, Status: status,
				Ready: i32(int32(ready)), Desired: i32(int32(ready + notReady)), Detail: strings.Join(ports, ", "),
				Age: age(e.CreationTimestamp.Time), CreatedAt: e.CreationTimestamp.Time})
		}

	case "endpointslices":
		l, err := c.DiscoveryV1().EndpointSlices(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, s := range l.Items {
			ready := 0
			for _, ep := range s.Endpoints {
				if ep.Conditions.Ready == nil || *ep.Conditions.Ready {
					ready++
				}
			}
			svc := s.Labels["kubernetes.io/service-name"]
			out = append(out, Item{Kind: "EndpointSlice", Name: s.Name, Namespace: s.Namespace, Status: readyStatus(int32(ready), int32(len(s.Endpoints))),
				Ready: i32(int32(ready)), Desired: i32(int32(len(s.Endpoints))), Detail: fmt.Sprintf("%s · service %s", s.AddressType, svc),
				Age: age(s.CreationTimestamp.Time), CreatedAt: s.CreationTimestamp.Time})
		}

	case "loadbalancers":
		l, err := c.CoreV1().Services(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, s := range l.Items {
			if s.Spec.Type != corev1.ServiceTypeLoadBalancer {
				continue
			}
			var addrs []string
			for _, in := range s.Status.LoadBalancer.Ingress {
				if in.Hostname != "" {
					addrs = append(addrs, in.Hostname)
				} else if in.IP != "" {
					addrs = append(addrs, in.IP)
				}
			}
			status := "Provisioned"
			if len(addrs) == 0 {
				status = "Pending"
			}
			var ports []string
			for _, p := range s.Spec.Ports {
				ports = append(ports, fmt.Sprintf("%d→%s", p.Port, p.TargetPort.String()))
			}
			out = append(out, Item{Kind: "LoadBalancer", Name: s.Name, Namespace: s.Namespace, Status: status,
				Detail: strings.TrimPrefix(strings.Join(addrs, ", ")+" · "+strings.Join(ports, ", "), " · "),
				Age:    age(s.CreationTimestamp.Time), CreatedAt: s.CreationTimestamp.Time})
		}

	// ── Config ───────────────────────────────────────────────
	case "serviceaccounts":
		l, err := c.CoreV1().ServiceAccounts(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, sa := range l.Items {
			automount := "token automount on"
			if sa.AutomountServiceAccountToken != nil && !*sa.AutomountServiceAccountToken {
				automount = "token automount off"
			}
			out = append(out, Item{Kind: "ServiceAccount", Name: sa.Name, Namespace: sa.Namespace, Status: "Active",
				Detail: automount, Age: age(sa.CreationTimestamp.Time), CreatedAt: sa.CreationTimestamp.Time})
		}

	case "roles", "clusterroles":
		if kind == "roles" {
			l, err := c.RbacV1().Roles(namespace).List(ctx, opts)
			if err != nil {
				return nil, err
			}
			for _, r := range l.Items {
				out = append(out, Item{Kind: "Role", Name: r.Name, Namespace: r.Namespace, Status: riskOfRules(r.Rules),
					Detail: fmt.Sprintf("%d rules", len(r.Rules)), Age: age(r.CreationTimestamp.Time), CreatedAt: r.CreationTimestamp.Time})
			}
		} else {
			l, err := c.RbacV1().ClusterRoles().List(ctx, opts)
			if err != nil {
				return nil, err
			}
			for _, r := range l.Items {
				if strings.HasPrefix(r.Name, "system:") {
					continue // built-in roles add noise; the API still has them
				}
				out = append(out, Item{Kind: "ClusterRole", Name: r.Name, Status: riskOfRules(r.Rules),
					Detail: fmt.Sprintf("%d rules", len(r.Rules)), Age: age(r.CreationTimestamp.Time), CreatedAt: r.CreationTimestamp.Time})
			}
		}

	case "rolebindings", "clusterrolebindings":
		subjects := func(n int, first string) string {
			if n == 0 {
				return "no subjects"
			}
			if n == 1 {
				return first
			}
			return fmt.Sprintf("%s +%d more", first, n-1)
		}
		if kind == "rolebindings" {
			l, err := c.RbacV1().RoleBindings(namespace).List(ctx, opts)
			if err != nil {
				return nil, err
			}
			for _, b := range l.Items {
				first := ""
				if len(b.Subjects) > 0 {
					first = b.Subjects[0].Kind + "/" + b.Subjects[0].Name
				}
				out = append(out, Item{Kind: "RoleBinding", Name: b.Name, Namespace: b.Namespace, Status: b.RoleRef.Kind,
					Detail: b.RoleRef.Name + " → " + subjects(len(b.Subjects), first), Age: age(b.CreationTimestamp.Time), CreatedAt: b.CreationTimestamp.Time})
			}
		} else {
			l, err := c.RbacV1().ClusterRoleBindings().List(ctx, opts)
			if err != nil {
				return nil, err
			}
			for _, b := range l.Items {
				if strings.HasPrefix(b.Name, "system:") {
					continue
				}
				first := ""
				if len(b.Subjects) > 0 {
					first = b.Subjects[0].Kind + "/" + b.Subjects[0].Name
				}
				status := b.RoleRef.Kind
				if b.RoleRef.Name == "cluster-admin" {
					status = "cluster-admin"
				}
				out = append(out, Item{Kind: "ClusterRoleBinding", Name: b.Name, Status: status,
					Detail: b.RoleRef.Name + " → " + subjects(len(b.Subjects), first), Age: age(b.CreationTimestamp.Time), CreatedAt: b.CreationTimestamp.Time})
			}
		}

	case "admissionwebhooks":
		v, err := c.AdmissionregistrationV1().ValidatingWebhookConfigurations().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, w := range v.Items {
			out = append(out, Item{Kind: "ValidatingWebhook", Name: w.Name, Status: "Validating",
				Detail: fmt.Sprintf("%d webhooks · %s", len(w.Webhooks), failurePolicies(len(w.Webhooks), func(i int) string {
					if w.Webhooks[i].FailurePolicy == nil {
						return ""
					}
					return string(*w.Webhooks[i].FailurePolicy)
				})), Age: age(w.CreationTimestamp.Time), CreatedAt: w.CreationTimestamp.Time})
		}
		m, err := c.AdmissionregistrationV1().MutatingWebhookConfigurations().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, w := range m.Items {
			out = append(out, Item{Kind: "MutatingWebhook", Name: w.Name, Status: "Mutating",
				Detail: fmt.Sprintf("%d webhooks · %s", len(w.Webhooks), failurePolicies(len(w.Webhooks), func(i int) string {
					if w.Webhooks[i].FailurePolicy == nil {
						return ""
					}
					return string(*w.Webhooks[i].FailurePolicy)
				})), Age: age(w.CreationTimestamp.Time), CreatedAt: w.CreationTimestamp.Time})
		}

	case "podsecurity":
		// Pod Security Standards are namespace labels (pod-security.kubernetes.io/*).
		l, err := c.CoreV1().Namespaces().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, n := range l.Items {
			enforce := n.Labels["pod-security.kubernetes.io/enforce"]
			warn := n.Labels["pod-security.kubernetes.io/warn"]
			audit := n.Labels["pod-security.kubernetes.io/audit"]
			status := "Not enforced"
			if enforce != "" {
				status = "Enforce: " + enforce
			}
			detail := fmt.Sprintf("warn %s · audit %s", orDash(warn), orDash(audit))
			out = append(out, Item{Kind: "PodSecurity", Name: n.Name, Status: status, Detail: detail,
				Age: age(n.CreationTimestamp.Time), CreatedAt: n.CreationTimestamp.Time})
		}

	// ── Storage ──────────────────────────────────────────────
	case "persistentvolumes":
		l, err := c.CoreV1().PersistentVolumes().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, pv := range l.Items {
			capacity := pv.Spec.Capacity[corev1.ResourceStorage]
			claim := "unbound"
			if pv.Spec.ClaimRef != nil {
				claim = pv.Spec.ClaimRef.Namespace + "/" + pv.Spec.ClaimRef.Name
			}
			out = append(out, Item{Kind: "PersistentVolume", Name: pv.Name, Status: string(pv.Status.Phase),
				Detail: fmt.Sprintf("%s · %s · %s · reclaim %s", capacity.String(), pv.Spec.StorageClassName, claim, pv.Spec.PersistentVolumeReclaimPolicy),
				Age:    age(pv.CreationTimestamp.Time), CreatedAt: pv.CreationTimestamp.Time})
		}

	case "persistentvolumeclaims":
		l, err := c.CoreV1().PersistentVolumeClaims(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, pvc := range l.Items {
			req := pvc.Spec.Resources.Requests[corev1.ResourceStorage]
			sc := ""
			if pvc.Spec.StorageClassName != nil {
				sc = *pvc.Spec.StorageClassName
			}
			out = append(out, Item{Kind: "PersistentVolumeClaim", Name: pvc.Name, Namespace: pvc.Namespace, Status: string(pvc.Status.Phase),
				Detail: fmt.Sprintf("%s · %s · volume %s", req.String(), orDash(sc), orDash(pvc.Spec.VolumeName)),
				Age:    age(pvc.CreationTimestamp.Time), CreatedAt: pvc.CreationTimestamp.Time})
		}

	case "storageclasses":
		l, err := c.StorageV1().StorageClasses().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, sc := range l.Items {
			status := "Available"
			if sc.Annotations["storageclass.kubernetes.io/is-default-class"] == "true" {
				status = "Default"
			}
			reclaim := ""
			if sc.ReclaimPolicy != nil {
				reclaim = string(*sc.ReclaimPolicy)
			}
			expand := "no expansion"
			if sc.AllowVolumeExpansion != nil && *sc.AllowVolumeExpansion {
				expand = "expandable"
			}
			out = append(out, Item{Kind: "StorageClass", Name: sc.Name, Status: status,
				Detail: fmt.Sprintf("%s · reclaim %s · %s", sc.Provisioner, orDash(reclaim), expand),
				Age:    age(sc.CreationTimestamp.Time), CreatedAt: sc.CreationTimestamp.Time})
		}

	case "volumeattachments":
		l, err := c.StorageV1().VolumeAttachments().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, va := range l.Items {
			status := "Detached"
			if va.Status.Attached {
				status = "Attached"
			}
			pv := ""
			if va.Spec.Source.PersistentVolumeName != nil {
				pv = *va.Spec.Source.PersistentVolumeName
			}
			out = append(out, Item{Kind: "VolumeAttachment", Name: va.Name, Status: status,
				Detail: fmt.Sprintf("%s → node %s · %s", orDash(pv), va.Spec.NodeName, va.Spec.Attacher),
				Age:    age(va.CreationTimestamp.Time), CreatedAt: va.CreationTimestamp.Time})
		}

	case "csidrivers":
		l, err := c.StorageV1().CSIDrivers().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, d := range l.Items {
			var modes []string
			for _, m := range d.Spec.VolumeLifecycleModes {
				modes = append(modes, string(m))
			}
			out = append(out, Item{Kind: "CSIDriver", Name: d.Name, Status: "Installed", Detail: orDash(strings.Join(modes, ", ")),
				Age: age(d.CreationTimestamp.Time), CreatedAt: d.CreationTimestamp.Time})
		}

	// ── Node pools ───────────────────────────────────────────
	case "nodepools":
		l, err := c.CoreV1().Nodes().List(ctx, opts)
		if err != nil {
			return nil, err
		}
		type pool struct {
			total, ready int32
			types, zones map[string]bool
			oldest       time.Time
		}
		pools := map[string]*pool{}
		for _, n := range l.Items {
			name := nodePoolName(n.Labels)
			p := pools[name]
			if p == nil {
				p = &pool{types: map[string]bool{}, zones: map[string]bool{}}
				pools[name] = p
			}
			p.total++
			for _, cond := range n.Status.Conditions {
				if cond.Type == corev1.NodeReady && cond.Status == corev1.ConditionTrue {
					p.ready++
				}
			}
			if t := n.Labels["node.kubernetes.io/instance-type"]; t != "" {
				p.types[t] = true
			}
			if z := n.Labels["topology.kubernetes.io/zone"]; z != "" {
				p.zones[z] = true
			}
			if p.oldest.IsZero() || n.CreationTimestamp.Time.Before(p.oldest) {
				p.oldest = n.CreationTimestamp.Time
			}
		}
		for name, p := range pools {
			detail := fmt.Sprintf("%d node(s)", p.total)
			if len(p.types) > 0 {
				detail += " · " + strings.Join(sortedKeys(p.types), ", ")
			}
			if len(p.zones) > 0 {
				detail += " · " + strings.Join(sortedKeys(p.zones), ", ")
			}
			out = append(out, Item{Kind: "NodePool", Name: name, Status: readyStatus(p.ready, p.total),
				Ready: i32(p.ready), Desired: i32(p.total), Detail: detail, Age: age(p.oldest), CreatedAt: p.oldest})
		}
		sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })

	// ── Troubleshooting ──────────────────────────────────────
	case "problempods":
		// Pods in CrashLoopBackOff, ImagePullBackOff/ErrImagePull, Pending, or last
		// terminated OOMKilled. Status = the problem; Detail = the evidence.
		l, err := c.CoreV1().Pods(namespace).List(ctx, opts)
		if err != nil {
			return nil, err
		}
		for _, p := range l.Items {
			problem, evidence := diagnosePod(&p)
			if problem == "" {
				continue
			}
			out = append(out, Item{Kind: "Pod", Name: p.Name, Namespace: p.Namespace, Status: problem, Detail: evidence,
				Age: age(p.CreationTimestamp.Time), CreatedAt: p.CreationTimestamp.Time})
		}

	default:
		return nil, fmt.Errorf("unsupported kind %q", kind)
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Namespace != out[j].Namespace {
			return out[i].Namespace < out[j].Namespace
		}
		return out[i].Name < out[j].Name
	})
	return nonNil(out), nil
}

// diagnosePod returns the most important problem with a pod and the evidence.
func diagnosePod(p *corev1.Pod) (string, string) {
	for _, cs := range append(p.Status.InitContainerStatuses, p.Status.ContainerStatuses...) {
		if w := cs.State.Waiting; w != nil {
			switch w.Reason {
			case "CrashLoopBackOff":
				last := ""
				if t := cs.LastTerminationState.Terminated; t != nil {
					last = fmt.Sprintf(" · last exit %d (%s)", t.ExitCode, t.Reason)
				}
				return "CrashLoopBackOff", fmt.Sprintf("container %s · %d restarts%s", cs.Name, cs.RestartCount, last)
			case "ImagePullBackOff", "ErrImagePull", "InvalidImageName":
				return "ImagePull error", fmt.Sprintf("container %s · %s · %s", cs.Name, cs.Image, strings.TrimSpace(w.Message))
			case "CreateContainerConfigError":
				return "Config error", fmt.Sprintf("container %s · %s", cs.Name, strings.TrimSpace(w.Message))
			}
		}
		if t := cs.LastTerminationState.Terminated; t != nil && t.Reason == "OOMKilled" {
			return "OOMKilled", fmt.Sprintf("container %s · %d restarts · exit %d", cs.Name, cs.RestartCount, t.ExitCode)
		}
	}
	if p.Status.Phase == corev1.PodPending {
		for _, c := range p.Status.Conditions {
			if c.Type == corev1.PodScheduled && c.Status == corev1.ConditionFalse {
				return "Pending", fmt.Sprintf("%s: %s", c.Reason, strings.TrimSpace(c.Message))
			}
		}
		return "Pending", "waiting to start"
	}
	if p.Status.Phase == corev1.PodFailed {
		return "Failed", strings.TrimSpace(p.Status.Reason + " " + p.Status.Message)
	}
	return "", ""
}

// riskOfRules flags roles that grant wildcard or secret access.
func riskOfRules(rules []rbacv1.PolicyRule) string {
	for _, r := range rules {
		if contains(r.Verbs, "*") && contains(r.Resources, "*") {
			return "Wildcard"
		}
	}
	for _, r := range rules {
		if contains(r.Resources, "secrets") || contains(r.Resources, "*") {
			return "Secret access"
		}
	}
	return "Scoped"
}

func contains(xs []string, v string) bool {
	for _, x := range xs {
		if x == v {
			return true
		}
	}
	return false
}

func failurePolicies(n int, at func(int) string) string {
	fail := 0
	for i := 0; i < n; i++ {
		if at(i) == "Fail" {
			fail++
		}
	}
	return fmt.Sprintf("%d fail-closed", fail)
}

func orDash(s string) string {
	if s == "" {
		return "—"
	}
	return s
}

func nonNil(items []Item) []Item {
	if items == nil {
		return []Item{}
	}
	return items
}

// nodePoolName reads the pool a node belongs to from the labels that managed
// Kubernetes services and Karpenter set. Nodes without one share a single
// "unlabeled" group instead of being given an invented name.
func nodePoolName(labels map[string]string) string {
	for _, key := range []string{
		"eks.amazonaws.com/nodegroup", "cloud.google.com/gke-nodepool", "kubernetes.azure.com/agentpool",
		"agentpool", "karpenter.sh/nodepool", "karpenter.sh/provisioner-name", "node.kubernetes.io/pool",
	} {
		if v := labels[key]; v != "" {
			return v
		}
	}
	if _, ok := labels["node-role.kubernetes.io/control-plane"]; ok {
		return "control-plane"
	}
	return "unlabeled"
}

func sortedKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
