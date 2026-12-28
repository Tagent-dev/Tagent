import type { ActiveEscalation, ClusterRegistration, NightGuardianConfig, EscalationConfig, EscalationStageDefinition, WorkspaceSettings, UserInfo } from "../api";
import { DEMO_ACCOUNT } from "../platform-mode";
import { type DemoState, demoIncidents, demoPods, demoNodes, demoDeployments, demoSummary, demoHistory, demoReport, demoIntegrations, iso, initialDemoState } from "./data";
import { type DemoRequest, list, text, requireItem, DemoApiError } from "./infrastructure";

function guardianRun(state: DemoState, now: number) {
    const reports = demoIncidents(state, now).filter(item => item.status !== "resolved").map(item => ({
        id: "GUARD-" + item.id, incident_id: item.id, title: item.title, namespace: item.namespace, target: item.service, detected_status: "Degraded", confidence: item.confidence, action: "restart-pod",
        result: { action: "restart-pod", target: item.service, status: "dry-run", message: "Demo guardian recommends reviewing evidence.", timestamp: iso(0, now), dry_run: true },
        recommendation: item.rootCause, created_at: iso(0, now), dry_run: true, evidence: item.evidence,
    }));
    return { started_at: iso(0.1, now), finished_at: iso(0, now), findings: reports.length, fixed: 0, reports };
}
function fleet(state: DemoState, now: number) {
    const active = demoIncidents(state, now).filter(item => item.status !== "resolved").length;
    const base: ClusterRegistration[] = [
        { id: "demo-prod", name: "commerce-prod-eks", environment: "production", region: "ap-south-1", provider: "aws", kubernetes_service: "Amazon EKS", container_registry: "Amazon ECR", status: "connected", health_score: 86, workloads: 25, nodes: 8, pods: 65, cpu_percent: 58, memory_percent: 72, active_incidents: active, last_scan_at: iso(0, now), created_at: iso(240, now) },
        { id: "demo-azure", name: "platform-prod-aks", environment: "production", region: "centralindia", provider: "azure", kubernetes_service: "Azure AKS", container_registry: "Azure Container Registry", status: "connected", health_score: 88, workloads: 20, nodes: 8, pods: 72, cpu_percent: 64, memory_percent: 78, active_incidents: 1, last_scan_at: iso(0, now), created_at: iso(180, now) },
        { id: "demo-gcp", name: "analytics-prod-gke", environment: "production", region: "asia-south1", provider: "gcp", kubernetes_service: "Google GKE", container_registry: "Artifact Registry", status: "connected", health_score: 98, workloads: 18, nodes: 7, pods: 60, cpu_percent: 48, memory_percent: 59, active_incidents: 0, last_scan_at: iso(0, now), created_at: iso(180, now) },
        { id: "demo-onprem", name: "edge-onprem-01", environment: "production", region: "Pune DC", provider: "on-premises", kubernetes_service: "OpenShift", container_registry: "Harbor", status: "connected", health_score: 96, workloads: 14, nodes: 8, pods: 55, cpu_percent: 51, memory_percent: 64, active_incidents: 0, last_scan_at: iso(0, now), created_at: iso(180, now) },
        { id: "demo-staging", name: "commerce-stage-eks", environment: "staging", region: "ap-south-1", provider: "aws", kubernetes_service: "Amazon EKS", container_registry: "Amazon ECR", status: "connected", health_score: 100, workloads: 15, nodes: 6, pods: 45, cpu_percent: 34, memory_percent: 47, active_incidents: 0, last_scan_at: iso(0, now), created_at: iso(240, now) },
        { id: "demo-local", name: "dev-lab-kind", environment: "development", region: "Developer lab", provider: "on-premises", kubernetes_service: "Kind", container_registry: "Harbor", status: "disconnected", health_score: 0, workloads: 8, nodes: 4, pods: 43, cpu_percent: 0, memory_percent: 0, active_incidents: 0, last_scan_at: iso(35, now), created_at: iso(180, now) },
    ];
    return [...base, ...state.extraClusters].filter(item => !state.removedClusters.includes(item.id));
}
function overview(state: DemoState, now: number) {
    const providers = demoIntegrations(state, now);
    const configured = providers.filter(provider => provider.configured).length;
    const activity = [
        ...state.simulatedEvents.map((event, index) => ({ id: "activity-" + index, operation: "test", provider_id: "slack", status: "success", source: "demo", title: event.title, created_at: event.timestamp })),
        { id: "demo-delivery", operation: "delivery", provider_id: "slack", status: "success", source: "demo", incident_id: "DEMO-1042", title: "Payment incident notification", created_at: iso(8, now) },
    ];
    return { as_of: iso(0, now), paused: state.paused, policy: state.policy,
        workflow_document: { schema_version: 1, resource_version: String(state.workspace.version), policy: state.policy, stages: state.stages, storage_available: true, updated_at: iso(0, now) },
        workflow: state.stages.map((stage, index) => ({ ...stage, level: index + 1, key: stage.id, delay_seconds: stage.wait_seconds, target_kind: stage.target_mode, target_configured: true, provider_configured: !stage.provider_id || state.integrations.includes(stage.provider_id) })),
        summary: { providers_total: providers.length, configured, healthy: configured, untested: 0, error: 0, active_escalations: state.escalations.filter(item => item.status === "active").length,
            history_total: state.escalations.length, activity_24h: activity.length, success_24h: activity.length, failed_24h: 0, warning_24h: 0 },
        providers, active: state.escalations.filter(item => item.status === "active"), history: state.escalations.filter(item => item.status !== "active"), activity };
}
export function operations(request: DemoRequest): unknown {
    const { state, route, parts, body, method, now } = request;
    const isWrite = method !== "GET";
    const incidents = demoIncidents(state, now);
    if (route === "auth/me" || route === "auth/admin") return { ...DEMO_ACCOUNT, phone: "" };
    if (route === "auth/status") return { setup_complete: true, store: "demo" };
    if (route.startsWith("auth/verify/")) {
        const user = state.users.find(item => item.id === parts[2] && !item.activated);
        return { valid: !!user, user: user || DEMO_ACCOUNT, company: DEMO_ACCOUNT.company };
    }
    if (route === "auth/activate") {
        const user = requireItem(state.users.find(item => item.id === text(body, "token") && !item.activated), "invitation");
        user.activated = true;
        return { token: "demo-session", expires_in: 3600, account: DEMO_ACCOUNT };
    }
    if (route === "incidents" || route === "incidents/stored") return list("incidents", incidents);
    if (parts[0] === "incidents" && parts[1]) return requireItem(incidents.find(item => item.id === parts[1]), "incident");
    if (route === "remediation/history" || route === "remediation/audit") return list("history", demoHistory(state, now));
    if (route === "remediation/policy") {
        if (method === "PUT") {
            state.safetyPolicy = { ...state.safetyPolicy, ...body, updated_at: iso(0, now) } as DemoState["safetyPolicy"];
        }
        return { ...state.safetyPolicy, storage_available: true };
    }
    if (route === "remediation/execute") {
        const action = text(body, "action"), target = text(body, "target"), namespace = text(body, "namespace");
        const dryRun = body.dry_run === true;
        if (!dryRun && state.safetyPolicy.kill_switch) throw new DemoApiError("Emergency kill switch is active. Automated remediation is paused.", 403);
        if (!dryRun && (state.safetyPolicy.protected_namespaces || []).includes(namespace)) throw new DemoApiError("This namespace is protected by the active safety policy.", 403);
        const decision = state.safetyPolicy.action_rules[action];
        if (!dryRun && decision === "blocked") throw new DemoApiError("This action is blocked by the active safety policy.", 403);
        if (!dryRun && (state.safetyPolicy.mode === "observer" || state.safetyPolicy.mode === "approval-required" || decision === "approval-required")) {
            return { action, target, namespace, status: "pending-approval", message: state.safetyPolicy.mode === "observer" ? "Observer mode records recommendations without executing changes." : "This action requires approval under the active safety policy.", timestamp: iso(0, now), dry_run: false };
        }
        if (!["restart-pod", "scale-deployment", "rollback-deployment", "cordon-node", "uncordon-node", "drain-node"].includes(action)) throw new DemoApiError("Choose a supported demo remediation.");
        const nodeAction = action.includes("node") && action !== "restart-pod";
        if (nodeAction && !demoNodes(state, now).some(node => node.name === target)) throw new DemoApiError("Sample node not found.", 404);
        if (!nodeAction && !demoPods(state).some(pod => pod.namespace === namespace && (pod.name === target || pod.name.startsWith(target + "-"))) && !demoDeployments(state).some(item => item.name === target && item.namespace === namespace)) throw new DemoApiError("Target does not exist in the sample namespace.", 404);
        const result = { action, target, namespace, status: dryRun ? "dry-run" : "success", message: dryRun ? "Demo dry run validated." : "Demo recovery completed and readiness verified.", timestamp: iso(0, now), dry_run: dryRun };
        state.history.unshift(result);
        if (!dryRun) {
            if (action === "cordon-node" || action === "drain-node") state.cordoned = Array.from(new Set([...state.cordoned, target]));
            if (action === "uncordon-node") state.cordoned = state.cordoned.filter(item => item !== target);
            if (action === "scale-deployment") state.scales[target] = Math.max(1, Number(body.replicas) || 4);
            for (const item of incidents.filter(item => item.namespace === namespace && (item.service === target || target.startsWith(item.service + "-")))) {
                state.resolved = Array.from(new Set([...state.resolved, item.id]));
                state.reports = [demoReport({ ...item, status: "resolved" }, now), ...state.reports.filter(report => report.incident_id !== item.id)];
            }
            state.simulatedEvents.unshift({ title: action + " verified for " + target, timestamp: iso(0, now) });
        }
        return result;
    }
    if (route === "night-guardian/config") { state.guardian = { ...state.guardian, ...body } as NightGuardianConfig; return state.guardian; }
    if (route === "guardian/enable" || route === "guardian/disable") { state.guardian.enabled = route.endsWith("enable"); return { status: "updated" }; }
    if (route === "night-guardian/run") {
        state.guardianRuns++;
        const before = guardianRun(state, now);
        let fixed = 0;
        if (state.guardian.enabled && state.guardian.auto_fix) {
            for (const item of incidents.filter(item => item.status !== "resolved" && item.namespace !== state.guardian.protected_namespace && (item.confidence || 0) >= state.guardian.confidence)) {
                state.resolved = Array.from(new Set([...state.resolved, item.id]));
                state.history.unshift({ action: "restart-pod", target: item.service, status: "success", message: "Demo guardian recovery verified.", dry_run: false, timestamp: iso(0, now) });
                state.reports.unshift(demoReport({ ...item, status: "resolved" }, now));
                fixed++;
            }
        }
        const run = { ...before, fixed, reports: before.reports.map(report => ({ ...report, confidence: report.confidence || 0, evidence: report.evidence || [], recommendation: report.recommendation || "", dry_run: !state.resolved.includes(report.incident_id), result: { ...report.result, status: state.resolved.includes(report.incident_id) ? "success" : "dry-run", dry_run: !state.resolved.includes(report.incident_id) } })) };
        state.latestGuardianRun = run;
        state.guardianReports = [...run.reports, ...state.guardianReports];
        return run;
    }
    if (route === "night-guardian/reports") return list("reports", state.guardianReports.length ? state.guardianReports : guardianRun(state, now).reports);
    if (route === "night-guardian/status" || route === "guardian/status") return { config: state.guardian, latest_run: state.latestGuardianRun || guardianRun(state, now), run_count: state.guardianRuns, report_count: state.guardianReports.length || guardianRun(state, now).reports.length, mode: state.guardian.auto_fix ? "auto" : "approval-required" };
    if (route === "chaos/experiments") return list("experiments", ["pod-kill", "network-delay", "memory-pressure", "node-drain"].map((type, index) => ({ id: type, name: ["Pod recovery", "Network latency", "Memory pressure", "Node evacuation"][index], type, target: "checkout-api", last_run: iso(60, now), last_result: "passed", description: "Rehearse recovery against the sample environment." })));
    if (parts[0] === "chaos" && parts[2] && parts[3] === "run") { state.simulatedEvents.unshift({ title: "Chaos rehearsal passed: " + parts[2], timestamp: iso(0, now) }); return { id: parts[2], status: "success", message: "Demo recovery rehearsal passed.", timestamp: iso(0, now) }; }
    if (route === "events/recent") return list("events", [...state.simulatedEvents.map(event => ({ ...event, type: "demo.action", source: "demo", detail: "Sample action completed", severity: "success" })), ...incidents.map(item => ({ type: "incident", source: item.service, title: item.title, detail: item.rootCause, severity: item.status === "resolved" ? "success" : item.severity, timestamp: item.startedAt }))]);
    if (route === "notification/overview") return overview(state, now);
    if (route === "integrations") { const items = demoIntegrations(state, now); return { ...list("integrations", items), connected: items.filter(item => item.configured).length }; }
    if (route === "integrations/health") return { total_integrations: 10, healthy: state.integrations.length, unhealthy: 0, overall_health: 100 };
    if (parts[0] === "integrations" && parts[1] === "config") {
        const id = parts[2];
        const provider = requireItem(demoIntegrations(state, now).find(item => item.id === id), "integration");
        if (method === "POST") { state.integrations = Array.from(new Set([...state.integrations, id])); return { status: "configured", message: "Demo connection saved. Delivery is simulated." }; }
        if (method === "DELETE") { state.integrations = state.integrations.filter(item => item !== id); return { status: "disconnected" }; }
        const fields = id === "email" ? ["smtp_host", "smtp_port", "smtp_user", "smtp_password", "from", "to"] : id === "jira" ? ["url", "email", "api_token", "project_key"] : ["webhook_url"];
        return { integration: { id, name: provider.name, setup_type: provider.setup_type, fields: fields.map(key => ({ key, label: key.replace(/_/g, " "), placeholder: "Sample " + key, required: true, secret: /password|token|webhook/.test(key) })) }, fields: Object.fromEntries(fields.map(key => [key, { has_value: provider.configured, value: provider.configured && !/password|token|webhook/.test(key) ? "demo.example.test" : "" }])), configured: provider.configured, storage_available: true };
    }
    if (parts[0] === "integrations" && parts[2] === "test") {
        requireItem(demoIntegrations(state, now).find(item => item.id === parts[1]), "integration");
        if (!state.integrations.includes(parts[1])) throw new DemoApiError("Configure the sample integration before testing it.");
        state.simulatedEvents.unshift({ title: parts[1] + " demo notification test", timestamp: iso(0, now) });
        return { id: parts[1], status: "success", health: "healthy", message: "Demo notification recorded in the activity feed." };
    }
    if (parts[0] === "integrations" && parts[1]) return requireItem(demoIntegrations(state, now).find(item => item.id === parts[1]), "integration");
    if (route === "notify") { state.simulatedEvents.unshift({ title: text(body, "title", "Demo notification"), timestamp: iso(0, now) }); return { status: "success", message: "Demo notification recorded." }; }
    if (route === "escalation/config") { if (isWrite) state.policy = { ...state.policy, ...body } as EscalationConfig; return method === "PUT" ? { status: "updated", config: state.policy } : state.policy; }
    if (route === "escalation/workflow") {
        if (isWrite) { state.policy = body.policy as EscalationConfig; state.stages = body.stages as EscalationStageDefinition[]; state.workspace.version++; }
        return overview(state, now).workflow_document;
    }
    if (route === "escalation/pause" || route === "escalation/resume") { state.paused = route.endsWith("pause"); return { status: state.paused ? "paused" : "running" }; }
    if (route === "escalation/active" || route === "escalation/history") return list("escalations", state.escalations.filter(item => route.endsWith("active") ? item.status === "active" : item.status !== "active"));
    if (route === "escalation/trigger") {
        const entry: ActiveEscalation = { id: "ESC-" + now, incident_id: text(body, "incident_id"), incident_title: text(body, "title"), severity: text(body, "severity"), status: "active", started_at: iso(0, now), steps: [{ level: 1, channel: "slack", status: "sent", target: "#demo-oncall", sent_at: iso(0, now), message: "Demo escalation" }], current_level: 1, planned_stage_count: state.stages.length, plan: state.stages };
        state.escalations.push(entry);
        return { status: "triggered", escalation: entry };
    }
    if (route === "escalation/acknowledge") { state.escalations = state.escalations.map(item => item.incident_id === text(body, "incident_id") ? { ...item, status: "acknowledged", acknowledged_at: iso(0, now), acknowledged_by: text(body, "by", "Demo SRE") } : item); return { status: "acknowledged" }; }
    if (route === "fleet/clusters") {
        if (isWrite) {
            const entry = { ...body, id: "demo-extra-" + now, status: "connected", health_score: 100, workloads: 0, nodes: 0, pods: 0, cpu_percent: 0, memory_percent: 0, active_incidents: 0, last_scan_at: iso(0, now), created_at: iso(0, now) } as ClusterRegistration;
            state.extraClusters.push(entry);
            return { status: "registered", id: entry.id };
        }
        return list("clusters", fleet(state, now));
    }
    if (route === "fleet/summary") {
        const clusters = fleet(state, now);
        return { total_clusters: clusters.length, healthy_clusters: clusters.filter(item => item.health_score >= 90).length, warning_clusters: clusters.filter(item => item.health_score < 90 && item.health_score >= 70).length, critical_clusters: 0, fleet_health_score: Math.round(clusters.reduce((sum, item) => sum + item.health_score, 0) / (clusters.length || 1)), total_workloads: clusters.reduce((sum, item) => sum + item.workloads, 0), total_nodes: clusters.reduce((sum, item) => sum + item.nodes, 0), total_pods: clusters.reduce((sum, item) => sum + item.pods, 0), total_incidents: incidents.filter(item => item.status !== "resolved").length, ai_confidence: 94, autonomous_actions: demoHistory(state, now).length };
    }
    if (parts[0] === "fleet" && method === "DELETE") { state.removedClusters.push(parts[2]); return { status: "removed" }; }
    if (route === "users") {
        if (isWrite) {
            const entry = { ...body, id: "demo-user-" + now, is_admin: false, pending: false, activated: false, created_at: iso(0, now), last_login: null } as UserInfo;
            state.users.push(entry);
            return { status: "created", user: entry, token: entry.id, access_link: "/access/" + entry.id };
        }
        return list("users", state.users);
    }
    if (parts[0] === "users") {
        const user = requireItem(state.users.find(item => item.id === parts[1]), "user");
        if (method === "DELETE") { state.users = state.users.filter(item => item.id !== user.id); return { status: "deleted" }; }
        if (parts[2] === "approve") { user.role = text(body, "role", "Viewer"); user.pending = false; return { status: "approved", user }; }
        if (parts[2] === "access-link") return { token: user.id, access_link: "/access/" + user.id };
    }
    if (route === "settings/workspace" || route === "settings/workspace/reset") {
        if (isWrite) {
            if (Number(body.version) !== state.workspace.version) throw new DemoApiError("Demo settings changed. Refresh before saving.", 409);
            const next = route.endsWith("reset") ? initialDemoState(now).workspace : { ...state.workspace, ...body } as WorkspaceSettings;
            state.workspace = { ...next, workspace_id: state.workspace.workspace_id, version: state.workspace.version + 1, updated_at: iso(0, now), updated_by: "Demo SRE" };
        }
        return state.workspace;
    }
    return undefined;
}
