"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
    Activity, ArrowRight, Bot, Boxes, CheckCircle2, CircleAlert, Cloud,
    Cpu, Database, HardDrive, Layers3, Network, Radio, Server,
    ShieldCheck, Sparkles,
} from "lucide-react";
import {
    getClusterInfo, getClusterState, getCostSummary, getFleetClusters,
    getFleetSummary, getIncidents, getMetricsSummary, getRemediationHistory,
    type ClusterInfo, type ClusterRegistration, type ClusterState, type CostSummary,
    type FleetSummaryResponse, type Incident, type MetricsSummary,
} from "@/lib/api";
import {
    Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis,
} from "recharts";

const requests = [18, 22, 24, 19, 13, 15, 21, 24, 19, 18, 23, 26, 22, 28, 39, 36, 31, 25, 26, 30, 33, 31, 35, 28];
const latency = [21, 24, 23, 20, 17, 19, 25, 31, 35, 34, 31, 28, 30, 35, 38, 32, 27, 30, 33, 29, 31, 26, 24, 20];
const errors = [24, 23, 20, 22, 21, 26, 29, 30, 27, 23, 24, 28, 29, 25, 23, 21, 24, 23, 19, 18, 20, 19, 16, 15];

const costs = [
    { name: "AWS", value: "$1,892.16", amount: 100, color: "#4668df" },
    { name: "Azure", value: "$1,284.80", amount: 68, color: "#20a78d" },
    { name: "GCP", value: "$1,103.76", amount: 58, color: "#8760db" },
    { name: "On-prem", value: "$401.50", amount: 21, color: "#e5a038" },
];

interface OverviewSnapshot {
    clusters: ClusterRegistration[];
    fleet: FleetSummaryResponse | null;
    cluster: ClusterState | null;
    clusterInfo: ClusterInfo | null;
    incidents: Incident[];
    metrics: MetricsSummary | null;
    costs: CostSummary | null;
    recoveries: number;
    loading: boolean;
    checkedAt: Date | null;
}

function trend(values: number[]) {
    return values.map((value, index) => ({ time: index, value }));
}

function MetricCard({ title, value, unit, color, values }: { title: string; value: string; unit: string; color: string; values: number[] | null }) {
    const id = title.toLowerCase().replace(/[^a-z]+/g, "-");
    return <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex items-start justify-between px-4 pt-4">
            <div><h3 className="text-sm font-semibold text-slate-900">{title}</h3><p className="mt-1 text-xs text-slate-500">Last 24 hours · simulated samples</p></div>
            <span className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500"><Activity className="h-4 w-4" /></span>
        </div>
        <p className="px-4 pt-3 text-[25px] font-semibold leading-none tracking-tight text-slate-900">{value}<span className="ml-1.5 text-xs font-medium text-slate-500">{unit}</span></p>
        <div className="h-[126px] px-2 pt-3" role={values?.length ? "img" : undefined} aria-label={values?.length ? `${title} time series` : undefined}>
            {values?.length ? <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend(values)} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                    <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.2} /><stop offset="100%" stopColor={color} stopOpacity={0.015} /></linearGradient></defs>
                    <CartesianGrid vertical={false} stroke="#edf1f5" strokeDasharray="2 4" />
                    <XAxis dataKey="time" tickFormatter={value => value === 0 ? "Start" : value === 6 ? "25%" : value === 12 ? "50%" : value === 18 ? "75%" : value === 23 ? "Now" : ""} ticks={[0, 6, 12, 18, 23]} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#8491a3" }} />
                    <Tooltip labelFormatter={() => "Time-series sample"} formatter={(sample) => [`${sample}`, title]} contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                    <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${id}-fill)`} isAnimationActive={false} />
                </AreaChart>
            </ResponsiveContainer> : <div className="flex h-full items-center justify-center px-6 text-center text-xs text-slate-500">No time-series samples are available from this telemetry source.</div>}
        </div>
        <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />{title}<span className="ml-auto">{values?.length ? "Time-series telemetry" : "Current value only"}</span></div>
    </section>;
}

function PanelTitle({ title, subtitle, href, linkText }: { title: string; subtitle: string; href: string; linkText: string }) {
    return <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5"><div><h2 className="text-base font-semibold tracking-tight text-slate-900">{title}</h2><p className="mt-0.5 text-xs text-slate-500">{subtitle}</p></div><Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-indigo-700 hover:text-indigo-900">{linkText}<ArrowRight className="h-3.5 w-3.5" /></Link></div>;
}

export function FleetOverview({ mode }: { mode: "demo" | "live" }) {
    const [snapshot, setSnapshot] = useState<OverviewSnapshot>({ clusters: [], fleet: null, cluster: null, clusterInfo: null, incidents: [], metrics: null, costs: null, recoveries: 0, loading: true, checkedAt: null });
    const refresh = useCallback(async () => {
        const [clusterList, fleetSummary, clusterState, clusterInfo, incidentList, metricsSummary, costSummary, remediation] = await Promise.all([
            getFleetClusters().catch(() => null), getFleetSummary().catch(() => null), getClusterState().catch(() => null),
            getClusterInfo().catch(() => null), getIncidents().catch(() => null), getMetricsSummary().catch(() => null),
            getCostSummary().catch(() => null), getRemediationHistory().catch(() => null),
        ]);
        const active = incidentList?.incidents || [];
        let clusters = clusterList?.clusters || [];
        if (clusters.length === 0 && (clusterInfo || clusterState)) {
            const state = clusterState?.summary;
            const readyPods = state?.running_pods ?? 0;
            const allPods = state?.total_pods ?? 0;
            const readyNodes = state?.ready_nodes ?? 0;
            const allNodes = state?.total_nodes ?? 0;
            const readiness = [allPods ? readyPods / allPods : null, allNodes ? readyNodes / allNodes : null].filter((value): value is number => value !== null);
            clusters = [{
                id: "live-connected-cluster", name: clusterInfo?.cluster_name || "Connected cluster",
                environment: clusterInfo?.environment || "Unknown", region: clusterInfo?.region || "Unknown",
                provider: clusterInfo?.provider || "Kubernetes", status: clusterInfo ? "connected" : "unknown",
                health_score: readiness.length ? Math.round(readiness.reduce((sum, value) => sum + value, 0) / readiness.length * 100) : 0,
                workloads: state?.total_deployments ?? 0, nodes: clusterInfo?.nodes ?? allNodes, pods: clusterInfo?.pods ?? allPods,
                cpu_percent: metricsSummary?.cluster_cpu_percent ?? 0, memory_percent: metricsSummary?.cluster_memory_percent ?? 0,
                active_incidents: active.filter(item => item.status !== "resolved").length,
                last_scan_at: clusterState?.scanned_at || new Date().toISOString(), created_at: clusterState?.scanned_at || new Date().toISOString(),
            }];
        }
        if (mode === "demo" && clusterList?.clusters?.length) clusters = clusterList.clusters;
        const recoveryCount = remediation?.history?.filter(item => item.status === "success" && !item.dry_run).length ?? 0;
        setSnapshot({ clusters, fleet: fleetSummary, cluster: clusterState, clusterInfo, incidents: active, metrics: metricsSummary, costs: costSummary, recoveries: recoveryCount, loading: false, checkedAt: new Date() });
    }, [mode]);

    useEffect(() => {
        let mounted = true;
        const load = () => { if (mounted) void refresh(); };
        load();
        const timer = window.setInterval(load, 30000);
        return () => { mounted = false; window.clearInterval(timer); };
    }, [refresh]);

    const clusterSummary = snapshot.cluster?.summary;
    const activeIncidents = useMemo(() => snapshot.incidents.filter(incident => incident.status !== "resolved").sort((a, b) => {
        const order = { critical: 0, high: 1, medium: 2, low: 3 };
        return order[a.severity] - order[b.severity] || Date.parse(b.startedAt) - Date.parse(a.startedAt);
    }), [snapshot.incidents]);
    const nodeCount = snapshot.fleet?.total_nodes ?? clusterSummary?.total_nodes ?? 0;
    const podCount = snapshot.fleet?.total_pods ?? clusterSummary?.total_pods ?? 0;
    const serviceCount = clusterSummary?.total_services ?? snapshot.fleet?.total_workloads ?? 0;
    const readyPods = clusterSummary?.running_pods ?? 0;
    const connectedClusters = snapshot.clusters.filter(cluster => cluster.status === "connected").length;
    const connectedRatio = snapshot.clusters.length ? Math.round(connectedClusters / snapshot.clusters.length * 100) : 0;
    const telemetry = snapshot.metrics?.control_plane;
    const metricSamples = telemetry?.series || [];
    const monthlyCost = snapshot.costs?.monthly_spend || (mode === "demo" ? "$4,682.22" : "Unavailable");
    const monthlyCostItems = snapshot.costs?.items || [];
    const readyPercent = podCount ? Math.round(readyPods / podCount * 100) : null;
    const resolvedIncidents = snapshot.incidents.filter(incident => incident.status === "resolved").length;
    const maxEstimate = Math.max(1, ...monthlyCostItems.map(row => Number.parseFloat(row.estimate.replace(/[^\d.]/g, "")) || 0));
    const costRows = mode === "demo" ? costs : monthlyCostItems.slice(0, 5).map((item, index) => ({
        name: `${item.name} · ${item.namespace}`, value: item.estimate,
        amount: Math.max(6, Math.min(100, Math.round((Number.parseFloat(item.estimate.replace(/[^\d.]/g, "")) || 0) / maxEstimate * 100))),
        color: ["#4668df", "#20a78d", "#8760db", "#e5a038", "#38a0c8"][index % 5],
    }));
    const incidentTotal = snapshot.incidents.length;
    const recoveryTotal = mode === "demo" ? resolvedIncidents : snapshot.recoveries;
    const unresolvedTotal = activeIncidents.length;
    const requestsSeries = mode === "demo" ? requests : metricSamples.map(sample => sample.requests);
    const latencySeries = mode === "demo" ? latency : metricSamples.map(sample => sample.api_latency_ms);
    const errorSeries = mode === "demo" ? errors : null;
    const requestsValue = mode === "demo" ? "28,169" : telemetry?.api_server.requests_per_sec.toLocaleString() || "—";
    const latencyValue = mode === "demo" ? "382" : telemetry?.api_server.latency_ms.toFixed(1) || "—";
    const errorValue = mode === "demo" ? "0.48" : telemetry?.api_server.error_rate.toFixed(2) || "—";

    return <div className="scrollbar min-h-0 flex-1 overflow-y-auto bg-[#f5f7fa]">
        <div className="mx-auto w-full max-w-[1680px] space-y-5 px-5 pb-8 pt-6 xl:px-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div><div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-500"><Layers3 className="h-4 w-4 text-indigo-600" />Fleet</div><h1 className="text-[28px] font-semibold leading-tight tracking-[-0.035em] text-slate-950">Operations overview</h1><p className="mt-1.5 text-sm text-slate-600">{mode === "demo" ? "Tagent e-commerce · one application across multiple cloud and on-premises environments." : "Your connected Kubernetes infrastructure, services, and current operational health."}</p></div>
                <div className="flex items-center gap-2"><Link href="/topology" className="action-secondary"><Network className="h-4 w-4" />Fleet topology</Link><Link href="/ai" className="action-primary"><Sparkles className="h-4 w-4" />Ask AI SRE</Link></div>
            </header>

            <section className="rounded-xl border border-indigo-100 bg-gradient-to-r from-white via-white to-indigo-50/60 px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,.03)]" aria-label="Demo scenario">
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700"><Boxes className="h-4 w-4" /></span><div><p className="text-sm font-semibold text-slate-900">{mode === "demo" ? "Tagent e-commerce" : snapshot.clusterInfo?.cluster_name || "Connected infrastructure"} <span className="font-normal text-slate-500">· {mode === "demo" ? "one project · multi-cloud" : snapshot.clusterInfo?.environment || "live platform"}</span></p><p className="mt-0.5 text-xs text-slate-500">{mode === "demo" ? "Simulated data and actions · no live infrastructure connected." : snapshot.loading ? "Reading current cluster and telemetry state…" : snapshot.checkedAt ? `Data refreshed ${snapshot.checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : "Waiting for connected cluster data."}</p></div></div><span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${mode === "demo" ? "border-indigo-100 bg-indigo-50 text-indigo-800" : connectedClusters ? "border-emerald-100 bg-emerald-50 text-emerald-800" : "border-amber-100 bg-amber-50 text-amber-800"}`}><Radio className="h-3 w-3" />{mode === "demo" ? `${connectedClusters || 5}/${snapshot.clusters.length || 6} environments connected · simulated` : connectedClusters ? `${connectedClusters} connected` : "Telemetry unavailable"}</span></div>
            </section>

            <section aria-label="Fleet summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    { label: "Application services", value: snapshot.loading ? "—" : String(serviceCount), sub: snapshot.loading ? "Loading inventory" : "Discovered services", icon: Boxes, tone: "text-indigo-600 bg-indigo-50" },
                    { label: "Kubernetes nodes", value: snapshot.loading ? "—" : String(nodeCount), sub: snapshot.fleet ? `Across ${snapshot.fleet.total_clusters} clusters` : snapshot.clusterInfo?.cluster_name || "Connected cluster", icon: Server, tone: "text-violet-600 bg-violet-50" },
                    { label: "Workload pods", value: snapshot.loading ? "—" : String(podCount), sub: clusterSummary ? `${readyPods} ready · ${Math.max(0, podCount - readyPods)} need attention` : "Waiting for pod inventory", icon: Layers3, tone: "text-emerald-700 bg-emerald-50" },
                    { label: "Monthly compute", value: snapshot.loading ? "—" : monthlyCost, sub: mode === "demo" ? "Simulated provider allocation" : snapshot.costs ? "Current cost data" : "Billing integration unavailable", icon: Cpu, tone: "text-amber-700 bg-amber-50" },
                ].map(item => <article key={item.label} className="rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                    <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-slate-600">{item.label}</p><p className="mt-2 text-[27px] font-semibold leading-none tracking-tight text-slate-950">{item.value}</p><p className="mt-2 text-xs text-slate-500">{item.sub}</p></div><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${item.tone}`}><item.icon className="h-[18px] w-[18px]" /></span></div>
                </article>)}
            </section>

            <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,.9fr)]">
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                    <PanelTitle title="Cluster and project health" subtitle="Provider-aware inventory and readiness" href="/clusters" linkText="Explore fleet" />
                    <div className="grid gap-3 p-4 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"><div className="flex items-center gap-2 text-sm font-medium text-slate-600"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Pod readiness</div><div className="mt-3 flex items-end justify-between"><strong className="text-[30px] leading-none tracking-tight text-slate-950">{readyPercent === null ? "—" : `${readyPercent}%`}</strong><span className="text-xs text-slate-500">{podCount ? `${readyPods} / ${podCount} ready` : "No pod inventory"}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${readyPercent ?? 0}%` }} /></div></div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"><div className="flex items-center gap-2 text-sm font-medium text-slate-600"><Radio className="h-4 w-4 text-indigo-600" />Clusters connected</div><div className="mt-3 flex items-end justify-between"><strong className="text-[30px] leading-none tracking-tight text-slate-950">{snapshot.clusters.length ? `${connectedRatio}%` : "—"}</strong><span className="text-xs text-slate-500">{snapshot.clusters.length ? `${connectedClusters} / ${snapshot.clusters.length} connected` : "No fleet inventory"}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${connectedRatio}%` }} /></div></div>
                    </div>
                    <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2 2xl:grid-cols-3">
                        {snapshot.clusters.map(cluster => <Link href="/clusters" key={cluster.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 transition-colors hover:border-indigo-200 hover:bg-indigo-50/30">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{cluster.provider.slice(0, 3).toUpperCase()}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{cluster.name}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{cluster.provider} · {cluster.region} · {cluster.nodes} nodes · {cluster.workloads} workloads</span></span>
                            <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${cluster.status === "connected" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{cluster.status}</span>
                        </Link>)}
                        {!snapshot.clusters.length && <p className="col-span-full rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">{snapshot.loading ? "Loading cluster inventory…" : "No clusters are registered. Connect a cluster to see its inventory here."}</p>}
                    </div>
                </article>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
                    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5"><div><h2 className="text-base font-semibold tracking-tight text-slate-900">{mode === "demo" ? "Overnight AI SRE" : "AI SRE operations"}</h2><p className="mt-0.5 text-xs text-slate-500">{snapshot.loading ? "Loading incident activity…" : `${incidentTotal} incidents in current workspace`}</p></div><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700"><Bot className="h-5 w-5" /></span></div>
                        <div className="grid grid-cols-2 gap-3 p-4"><div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3"><p className="text-xs text-slate-600">{mode === "demo" ? "Verified recoveries" : "Successful remediations"}</p><p className="mt-1 text-2xl font-semibold text-emerald-700">{mode === "demo" ? resolvedIncidents : snapshot.recoveries}</p></div><div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3"><p className="text-xs text-slate-600">Unresolved</p><p className="mt-1 text-2xl font-semibold text-amber-700">{unresolvedTotal}</p></div></div>
                        <div className="mx-4 mb-4 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3.5"><div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Sparkles className="h-4 w-4 text-indigo-600" />Principal AI SRE</div><p className="mt-1.5 text-xs leading-relaxed text-slate-600">Combines Kubernetes, Application, Cloud &amp; Network, and Deployment evidence. Policy authorises only reviewed actions.</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-2"><Link href="/reports" className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">Open overnight report centre <ArrowRight className="h-3.5 w-3.5" /></Link><Link href="/briefing" className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">Join all-incident meeting <ArrowRight className="h-3.5 w-3.5" /></Link></div></div>
                    </article>
                    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                        <PanelTitle title="Highest priority" subtitle="Incidents that need attention" href="/incidents" linkText="View incidents" />
                        <div className="space-y-2 p-4">
                            {activeIncidents.slice(0, 3).map(incident => <Link href={`/incidents/${encodeURIComponent(incident.id)}`} key={incident.id} className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 hover:border-indigo-200 hover:bg-slate-50"><span className={`mt-0.5 rounded-md px-2 py-1 text-xs font-bold ${incident.severity === "critical" || incident.severity === "high" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>{incident.severity.toUpperCase()}</span><span className="min-w-0"><span className="block text-sm font-semibold leading-snug text-slate-900">{incident.title}</span><span className="mt-1 block text-xs text-slate-500">{incident.id} · {incident.status} · {incident.namespace}/{incident.service}</span></span></Link>)}
                            {!activeIncidents.length && <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-500">{snapshot.loading ? "Loading incidents…" : "No active incidents."}</p>}
                        </div>
                    </article>
                </div>
            </section>

            <section aria-label="Fleet service metrics" className="grid gap-4 xl:grid-cols-3">
                <MetricCard title="API requests per second" value={requestsValue} unit="req/s" color="#4968df" values={requestsSeries.length ? requestsSeries : null} />
                <MetricCard title="API server latency" value={latencyValue} unit="ms" color="#22a78a" values={latencySeries.length ? latencySeries : null} />
                <MetricCard title="API server error rate" value={errorValue} unit="%" color="#d99a3b" values={errorSeries} />
            </section>

            <section className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,.85fr)]">
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                    <PanelTitle title="Multi-cloud fleet topology" subtitle="Independent clusters connected to Tagent" href="/topology" linkText="Open topology" />
                    <div className="relative grid min-h-[275px] items-center gap-3 overflow-hidden bg-[#fbfcfe] p-4 sm:grid-cols-[1fr_1.15fr_1fr]" style={{ backgroundImage: "radial-gradient(#d8e0eb 0.8px, transparent 0.8px)", backgroundSize: "18px 18px" }}>
                        <div className="relative z-10 space-y-2.5">{snapshot.clusters.slice(0, Math.ceil(snapshot.clusters.length / 2)).map(cluster => <div key={cluster.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700"><Cloud className="h-4 w-4" /></span><span className="min-w-0"><strong className="block truncate text-sm text-slate-900">{cluster.name}</strong><span className="mt-0.5 block truncate text-xs text-slate-500">{cluster.provider} / {cluster.region}</span></span></div>)}</div>
                        <div className="relative z-10 space-y-2"><div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/95 p-3.5 shadow-sm"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-indigo-700"><Layers3 className="h-5 w-5" /></span><span><strong className="block text-sm text-slate-900">Tagent control plane</strong><span className="mt-0.5 block text-xs text-slate-600">{snapshot.clusters.length} registered clusters</span></span></div><div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/95 p-3.5 shadow-sm"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-indigo-700"><Activity className="h-4 w-4" /></span><span><strong className="block text-sm text-slate-900">Platform telemetry</strong><span className="mt-0.5 block text-xs text-slate-600">{snapshot.metrics?.control_plane ? "Control plane metrics connected" : "Metrics, logs and traces"}</span></span></div></div>
                        <div className="relative z-10 space-y-2.5">{snapshot.clusters.slice(Math.ceil(snapshot.clusters.length / 2)).map(cluster => <div key={cluster.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><Server className="h-4 w-4" /></span><span className="min-w-0"><strong className="block truncate text-sm text-slate-900">{cluster.name}</strong><span className="mt-0.5 block truncate text-xs text-slate-500">{cluster.nodes} nodes / {cluster.pods} pods</span></span></div>)}{!snapshot.clusters.length && <p className="text-center text-sm text-slate-500">{snapshot.loading ? "Loading registered clusters..." : "Register clusters to populate fleet topology."}</p>}</div>
                        <div aria-hidden className="pointer-events-none absolute inset-x-[25%] top-1/2 hidden h-px -translate-y-1/2 border-t border-dashed border-indigo-300 sm:block" />
                    </div>                </article>
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
                    <div className="border-b border-slate-200 px-4 py-3.5"><h2 className="text-base font-semibold tracking-tight text-slate-900">{mode === "demo" ? "Compute cost by provider" : "Current cost estimates"}</h2><p className="mt-0.5 text-xs text-slate-500">{mode === "demo" ? "Simulated monthly allocation" : "Based on connected billing data"}</p></div>
                    {costRows.length ? <div className="space-y-5 p-4">{costRows.map(cost => <div key={cost.name}><div className="mb-2 flex items-center justify-between gap-3"><span className="text-sm text-slate-600">{cost.name}</span><strong className="text-sm tabular-nums text-slate-900">{cost.value}</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${cost.amount}%`, backgroundColor: cost.color }} /></div></div>)}</div> : <p className="px-4 py-8 text-center text-sm text-slate-500">{snapshot.loading ? "Loading cost data…" : "No cost data is available. Connect a billing source to populate this panel."}</p>}
                    <div className="mx-4 mb-4 flex items-start gap-2 rounded-lg border border-amber-100 bg-amber-50/60 p-3 text-xs leading-relaxed text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{mode === "demo" ? "Sample cost allocation for the Demo workspace." : "Live estimates come from the connected platform billing integration."}</div>
                </article>
            </section>

            <footer className="pb-2 text-center text-xs text-slate-500">Tagent · Incidents happen. Tagent handles them. <span className="mx-1.5 text-slate-300">|</span> Interactive demo prototype</footer>
        </div>
    </div>;
}
