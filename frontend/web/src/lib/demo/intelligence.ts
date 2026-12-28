import type { KnowledgeEntry } from "../api";
import { type DemoState, iso, demoIncidents, demoSummary, demoHistory, demoKnowledge, demoReport, demoPods } from "./data";
import { type DemoRequest, text, list, requireItem } from "./infrastructure";

export function chat(message: string, state: DemoState, now: number) {
    const incidents = demoIncidents(state, now).filter(item => item.status !== "resolved");
    const summary = demoSummary(state);
    const question = message.toLowerCase();
    let response = "The sample cluster has " + summary.ready_nodes + " ready nodes, " + summary.running_pods + "/" + summary.total_pods + " running pods, and " + incidents.length + " open incidents. ";
    if (/change|deploy|rollout/.test(question)) response += "Revision 42 increased the payment connection pool before the memory restart. Review resource settings in Investigations.";
    else if (/memory|root|payment|crash/.test(question)) response += (incidents.find(item => item.service === "payment-api")?.rootCause || "Payment workloads are healthy after the sample recovery.") + " Review evidence and verify pod readiness.";
    else if (/cpu|pending|inventory/.test(question)) response += "The inventory worker requests more CPU than its selected pool can provide. Review scheduling constraints and adjust requests.";
    else if (/fix|remediat|restart/.test(question)) response += "Open an incident investigation, review evidence, and request a pod restart to rehearse recovery. Actions update this sample scenario.";
    else if (/briefing|report|last night/.test(question)) response += "Checkout recovered after rollback. Its report records evidence, recovery checks, and prevention recommendations.";
    else response += "Explore Investigations for evidence, Metrics for utilization, and Knowledge Base for recovery steps.";
    return { response: "Demo scenario · " + new Date(now).toLocaleString() + "\n\n" + response, model: "demo-scenario", context_source: "demo" };
}
export function risks(state: DemoState, now: number) {
    return demoIncidents(state, now).filter(item => item.status !== "resolved").map((item, index) => ({
        service: item.service, namespace: item.namespace, risk_score: index === 0 ? 88 : 71, risk_level: index === 0 ? "critical" : "high",
        factors: [{ type: index === 0 ? "resource" : "scheduling", detail: item.rootCause!, weight: 0.8 }],
        prediction: item.rootCause!, recommended_action: index === 0 ? "Review deployment and memory limits" : "Add capacity or adjust CPU requests",
    }));
}
function predictions(state: DemoState, now: number) {
    return risks(state, now).map(risk => ({ resource: risk.service, service: risk.service, namespace: risk.namespace,
        predicted_issue: risk.prediction, probability: 0.86, time_to_failure: "30 minutes", time_horizon: "30 minutes",
        evidence: risk.factors.map(factor => factor.detail), preventive_action: risk.recommended_action, trend_direction: "increasing", confidence: 0.91 }));
}
function stats(state: DemoState, now: number) {
    return { data_points: 960, tracked_resources: demoPods(state).length, active_predictions: predictions(state, now).length, collection_interval: "15s", history_window: "4 hours", algorithms: ["restart_acceleration", "resource_trend", "status_transition"] };
}
function detections(state: DemoState, now: number) {
    return demoIncidents(state, now).filter(item => item.status !== "resolved").map((item, index) => ({
        plugin: index === 0 ? "high-restart-detector" : "pending-pod-detector", title: item.title, severity: item.severity,
        service: item.service, namespace: item.namespace, evidence: item.evidence, recommendation: item.rootCause, detected_at: now / 1000,
    })).filter(item => !state.disabledPlugins.includes(item.plugin));
}
function briefing(state: DemoState, now: number) {
    const incidents = demoIncidents(state, now);
    const history = demoHistory(state, now);
    return { id: "DEMO-BRIEFING", generated_at: iso(0, now), period: "Last 24 hours", greeting: "Your SRE briefing · " + new Date(now).toLocaleDateString(),
        summary: "Sample commerce environment has " + incidents.filter(item => item.status !== "resolved").length + " open incidents. Checkout has recovered. Review payment memory pressure and inventory scheduling.",
        sections: {
            incidents: incidents.map(item => ({ ...item, root_cause: item.rootCause })), remediations: history,
            cluster_health: { status: incidents.some(item => item.status !== "resolved") ? "Degraded" : "Healthy", nodes: "3 Ready", pods: demoSummary(state).running_pods + " running" },
            guardian: { enabled: state.guardian.enabled, mode: state.guardian.auto_fix ? "auto" : "approval-required", runs: state.guardianRuns, reports: incidents.length, confidence: state.guardian.confidence },
            recommendations: ["Review payment resource limits", "Investigate inventory scheduling", "Validate recovery after remediation"],
        },
        stats: { total_incidents: incidents.length, critical_incidents: incidents.filter(item => item.severity === "critical" && item.status !== "resolved").length, high_incidents: incidents.filter(item => item.severity === "high" && item.status !== "resolved").length,
            remediations_executed: history.length, successful_remediations: history.filter(item => item.status === "success").length, failed_remediations: 0, guardian_active: state.guardian.enabled, guardian_runs: state.guardianRuns },
        model: "demo-scenario",
    };
}
export function intelligence(request: DemoRequest): unknown {
    const { state, route, parts, url, body, method, now } = request;
    const incidents = demoIncidents(state, now);
    const incident = () => requireItem(incidents.find(item => item.id === text(body, "incident_id", parts[1])), "incident");
    if (route === "ai/chat") return chat(text(body, "message"), state, now);
    if (route === "ai/rca") {
        const item = incident();
        return { incident_id: item.id, root_cause: item.rootCause, confidence: (item.confidence || 90) / 100, evidence: item.evidence,
            recommendations: ["Review deployment revision and resource settings", "Request rollback or pod restart", "Verify readiness and error rate"], blast_radius: item.blastRadius, severity: item.severity, model: "demo-scenario" };
    }
    if (route === "ai/analyze") {
        const item = incident();
        return { incident_id: item.id, severity: item.severity, summary: item.rootCause, correlated_events: (item.evidence || []).map(detail => ({ type: "Kubernetes event", resource: item.service, detail })),
            blast_radius: { affected_services: item.blastRadius, affected_pods: 1, affected_namespaces: [item.namespace], user_impact: "Checkout operations may be delayed." },
            timeline: [{ time: iso(12, now), event: "Deployment revision changed" }, { time: item.startedAt, event: item.title }, { time: iso(0, now), event: "Evidence correlated" }], model: "demo-scenario" };
    }
    if (route === "knowledge/entries") return list("entries", demoKnowledge(state, now).filter(entry => !url.searchParams.get("category") || entry.category === url.searchParams.get("category")));
    if (route === "knowledge/stats") {
        const entries = demoKnowledge(state, now);
        return { total_entries: entries.length, categories: Object.fromEntries([...new Set(entries.map(entry => entry.category))].map(category => [category, entries.filter(entry => entry.category === category).length])),
            top_services: entries.map(entry => ({ service: entry.service, entries: 1, total_occurrences: entry.occurrence_count })) };
    }
    if (route === "knowledge/search") {
        const words = text(body, "query").toLowerCase().split(/\s+/).filter(Boolean);
        return { results: demoKnowledge(state, now).filter(entry => words.some(word => (entry.title + entry.description + entry.tags.join(" ")).toLowerCase().includes(word))).slice(0, Number(body.limit) || 5), query: body.query, model: "demo-scenario" };
    }
    if (route === "knowledge/ingest") {
        const id = "KB-DEMO-" + now;
        state.knowledge.unshift({ ...body, id, tags: body.tags || [], metadata: {}, occurrence_count: 1, success_rate: 100, first_seen_at: iso(0, now), last_seen_at: iso(0, now) } as KnowledgeEntry);
        return { status: "ingested", id };
    }
    if (route === "knowledge/auto-ingest") {
        const existing = new Set(state.knowledge.map(item => item.id));
        const entries = demoKnowledge(state, now).filter(item => !existing.has(item.id));
        state.knowledge.push(...entries);
        return { status: "completed", ingested: entries.length, errors: [] };
    }
    if (route === "knowledge/feedback") {
        const entry = requireItem(demoKnowledge(state, now).find(item => item.id === text(body, "entry_id")), "knowledge entry");
        entry.success_rate = body.success ? 100 : 50;
        state.knowledge = [entry, ...state.knowledge.filter(item => item.id !== entry.id)];
        return { status: "updated" };
    }
    if (route === "knowledge/recommend") return { recommendations: [{ action: "rollback-deployment", target: text(body, "service", "payment-api"), confidence: 0.94, reasoning: "Sample evidence links the restart spike to revision 42.", risk: "medium", similar_incidents: 3, knowledge_base_match: "KB-DEMO-1042" }], query: body.query, model: "demo-scenario" };
    if (route === "risks/scores") return { ...list("services", risks(state, now)), calculated_at: iso(0, now) };
    if (route === "risks/summary") {
        const services = risks(state, now);
        return { overall_score: services.length ? 72 : 15, overall_level: services.length ? "high" : "low", total_services_at_risk: services.length, critical_count: services.filter(item => item.risk_level === "critical").length, high_count: services.filter(item => item.risk_level === "high").length, medium_count: 0, low_count: 0, prevented_incidents: state.resolved.length + 1, ai_confidence: 94, categories: { resource: services.length, deployment: 1 }, top_risks: services.map(item => ({ service: item.service, namespace: item.namespace, score: item.risk_score, level: item.risk_level, top_factor: item.factors[0].detail })), trend: "stable" };
    }
    if (route === "risks/predictions") return list("predictions", predictions(state, now));
    if (route === "risks/analyze") return { service: body.service, analysis: chat(text(body, "service"), state, now).response, model: "demo-scenario" };
    if (route === "predictive/stats") return stats(state, now);
    if (route === "predictive/predictions") return { ...list("predictions", predictions(state, now)), model_stats: stats(state, now) };
    if (route === "predictive/explain") return { resource: body.resource, explanation: text(body, "predicted_issue"), root_cause_hypothesis: "Sample telemetry shows rising pressure after a rollout.", recommended_actions: ["Review resource requests", "Rehearse an approved rollback"], confidence: 0.91, model: "demo-scenario" };
    if (route === "predictive/collect") return { status: "collected", data_points: 960 };
    if (route === "plugins") {
        const plugins = [...["high-restart-detector", "degraded-deployment-detector", "pending-pod-detector"].map(name => ({
            name, version: "1.0.0", type: "detector", description: "Sample Kubernetes health detector", author: "Tagent", enabled: !state.disabledPlugins.includes(name), detection_count: detections(state, now).length, last_run: now / 1000, error: null,
        })), ...state.plugins];
        return { ...list("plugins", plugins), detectors: plugins.length, analyzers: 0, actions: 0 };
    }
    if (route === "plugins/detections" || route === "plugins/run-detectors") return { status: "completed", ...list("detections", detections(state, now)) };
    if (route === "plugins/install") {
        const name = text(body, "filename", "demo-plugin.py").replace(/\.py$/, "").replace(/_/g, "-");
        state.plugins.push({ name, version: "1.0.0", type: "detector", description: "Demo registration. Uploaded source is never executed.", author: "Demo SRE", enabled: true, detection_count: 0, last_run: now / 1000, error: null });
        return { status: "registered", plugins: [name] };
    }
    if (parts[0] === "plugins" && (parts[1] === "enable" || parts[1] === "disable")) {
        state.disabledPlugins = state.disabledPlugins.filter(name => name !== parts[2]);
        if (parts[1] === "disable") state.disabledPlugins.push(parts[2]);
        state.plugins = state.plugins.map(plugin => plugin.name === parts[2] ? { ...plugin, enabled: parts[1] === "enable" } : plugin);
        return { status: "updated" };
    }
    if (parts[0] === "plugins" && method === "DELETE") { state.plugins = state.plugins.filter(plugin => plugin.name !== parts[1]); state.disabledPlugins.push(parts[1]); return { status: "removed" }; }
    if (route === "plugins/analyze") return { summary: "Demo analysis completed", confidence: 0.9, severity: "medium", recommendations: ["Review resource configuration"] };
    if (route === "plugins/action") return { status: "success", message: "Sample action rehearsed in demo." };
    if (route === "reports") return list("reports", [...state.reports, ...incidents.filter(item => item.status === "resolved" && !state.reports.some(report => report.incident_id === item.id)).map(item => demoReport(item, now))]);
    if (route === "reports/generate" || route === "reports/generate-all") {
        const selected = route.endsWith("generate-all") ? incidents : [incident()];
        const reports = selected.map(item => demoReport(item, now));
        for (const report of reports) state.reports = [report, ...state.reports.filter(item => item.id !== report.id)];
        return { status: "generated", report_id: reports[0].id, title: reports[0].title, generated: reports.map(item => ({ report_id: item.id, incident_id: item.incident_id, title: item.title })), total: reports.length };
    }
    if (parts[0] === "reports" && parts[1]) return requireItem([...state.reports, ...incidents.map(item => demoReport(item, now))].find(report => report.id === parts[1]), "report");
    if (route === "briefing/latest" || route === "briefing/generate") return briefing(state, now);
    if (route === "briefing/history") return list("briefings", [briefing(state, now)]);
    return undefined;
}
