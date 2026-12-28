"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getResourceList, getMetricsSummary, type MetricsSummary, type WorkloadItem } from "@/lib/api";
import { ColumnPicker, ExportButton, exportCsv } from "@/components/ui/InventoryControls";
import { formatBytes, formatCores } from "@/components/nodes/node-ui";

const componentName = (item: WorkloadItem) => ["kube-apiserver", "etcd", "kube-scheduler", "kube-controller-manager", "coredns", "kube-proxy"].find(name => item.name.startsWith(name) || item.detail?.startsWith(name)) || item.detail?.split(" · ")[0] || item.name;
type Component = { name: string; namespace: string; ready: number; desired: number; cpu: number | null; memory: number | null; pods: WorkloadItem[] };
type Telemetry = NonNullable<MetricsSummary["control_plane"]>;

function ChartPanel({ title, subtitle, series, leftKey, rightKey, leftUnit, rightUnit, stats }: {
    title: string; subtitle: string; series: Telemetry["series"] | undefined; leftKey: string; rightKey: string; leftUnit: string; rightUnit: string; stats: { value: string; label: string }[];
}) {
    return <section className="reference-panel"><div className="px-4 pt-4"><h3 className="text-xs font-semibold text-slate-900">{title}</h3><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>
        <div className="relative h-[166px] px-2 pb-1 pt-4">
            {series?.length ? <ResponsiveContainer width="100%" height="100%"><ComposedChart data={series} margin={{ top: 5, left: -16, right: -10, bottom: 0 }}>
                <defs><linearGradient id={"fill-" + leftKey} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3d73e8" stopOpacity={0.3} /><stop offset="100%" stopColor="#3d73e8" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid stroke="#e8edf5" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="timestamp" tickFormatter={value => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} tick={{ fontSize: 9, fill: "#64748b" }} minTickGap={30} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 9, fill: "#64748b" }} axisLine={false} tickLine={false} width={46} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9, fill: "#64748b" }} axisLine={false} tickLine={false} width={42} />
                <Tooltip labelFormatter={value => new Date(String(value)).toLocaleTimeString()} formatter={(value, name) => [Number(value).toFixed(1) + (name === leftKey ? leftUnit : rightUnit), name === leftKey ? subtitle.split(" & ")[0] : rightKey]} contentStyle={{ fontSize: 11, borderRadius: 7, border: "1px solid #dfe4ed" }} />
                <Area yAxisId="left" dataKey={leftKey} stroke="#2d66d9" strokeWidth={1.7} fill={"url(#fill-" + leftKey + ")"} type="monotone" isAnimationActive={false} />
                <Line yAxisId="right" dataKey={rightKey} stroke="#8b5ce6" strokeWidth={1.6} dot={false} type="monotone" isAnimationActive={false} />
            </ComposedChart></ResponsiveContainer> : <div className="flex h-full flex-col items-center justify-center gap-1 text-center"><p className="text-xs text-slate-500">Telemetry unavailable</p><p className="max-w-[240px] text-xs text-slate-400">This metric has not been reported by the monitoring service.</p></div>}
        </div>
        <div className="mx-3 grid grid-cols-4 border-t border-border py-3">{stats.map(item => <div key={item.label} className="text-center"><p className="text-xs font-semibold text-slate-900">{item.value}</p><p className="mt-1 text-xs text-slate-500">{item.label}</p></div>)}</div>
    </section>;
}
export default function ControlPlanePage() {
    const [items, setItems] = useState<WorkloadItem[]>([]);
    const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("all");
    const [namespace, setNamespace] = useState("all");
    const [hidden, setHidden] = useState<string[]>([]);
    const [selected, setSelected] = useState<Component | null>(null);
    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            const [resources, monitoring] = await Promise.all([getResourceList("/api/v1/workloads/controlplane"), getMetricsSummary().catch(() => null)]);
            setItems(resources.items); setMetrics(monitoring); setError("");
        } catch (error) { setError(error instanceof Error ? error.message : "Control plane unavailable"); }
        finally { setLoading(false); setRefreshing(false); }
    }, []);
    useEffect(() => { load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, [load]);
    const components = useMemo(() => {
        const groups = new Map<string, Component>();
        for (const item of items) {
            const name = componentName(item), key = item.namespace + "/" + name;
            const component = groups.get(key) || { name, namespace: item.namespace, ready: 0, desired: 0, cpu: null, memory: null, pods: [] };
            component.ready += item.ready ?? 0; component.desired += item.desired ?? 0; component.pods.push(item);
            const metric = metrics?.pod_metrics?.find(pod => pod.pod === item.name && pod.namespace === item.namespace);
            if (metric) { component.cpu = (component.cpu || 0) + metric.cpu_cores; component.memory = (component.memory || 0) + metric.memory_bytes; }
            groups.set(key, component);
        }
        return [...groups.values()];
    }, [items, metrics]);
    const healthy = (item: Component) => item.desired > 0 && item.ready === item.desired;
    const visible = components.filter(item => (!query || (item.name + item.namespace).toLowerCase().includes(query.toLowerCase())) && (namespace === "all" || item.namespace === namespace) && (status === "all" || healthy(item) === (status === "healthy")));
    const ready = components.filter(healthy).length;
    const telemetry = metrics?.control_plane;
    const known = (value?: number, suffix = "") => value === undefined ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 2 }) + suffix;
    const info = (name: string) => components.find(item => item.name === name);
    const ratio = (name: string) => { const item = info(name); return item ? item.ready + " / " + item.desired : "—"; };
    const columns = ["Namespace", "Status", "Ready Replicas", "CPU Usage", "Memory Usage", "Response / Latency", "AI Health Assessment"];
    const show = (name: string) => !hidden.includes(name);
    const responseFor = (name: string) => name === "kube-apiserver" ? known(telemetry?.api_server.latency_ms, "ms p99") : name === "etcd" ? known(telemetry?.etcd.write_latency_ms, "ms write") : name === "coredns" ? known(telemetry?.dns.latency_ms, "ms query") : "—";
    const rowValues = (item: Component) => [item.name, item.namespace, healthy(item) ? "Healthy" : "Needs attention", item.ready + "/" + item.desired, formatCores(item.cpu), formatBytes(item.memory), responseFor(item.name), healthy(item) ? "Healthy · Ready replicas available" : "Review readiness and pod events"];
    return <div className="scrollbar min-h-0 flex-1 overflow-y-auto"><div className="workspace-page">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="page-heading">Components</h2><p className="mt-1.5 text-xs text-slate-500">Inventory across all namespaces · Core control plane infrastructure, system services, and API server telemetry.</p></div><div className="flex gap-2"><button onClick={load} disabled={refreshing} className="action-secondary"><RefreshCw className={"h-3.5 w-3.5 " + (refreshing ? "animate-spin" : "")} />Refresh</button><Link href="/ai" className="action-primary"><Sparkles className="h-3.5 w-3.5" />Ask AI SRE</Link></div></header>
        <div className={"reference-insight " + (error || components.some(item => !healthy(item)) ? "warning" : "")}><Sparkles className="h-4 w-4 shrink-0 text-indigo-500" /><p><strong>AI SRE Insight</strong> · {error || (loading ? "Collecting control plane resource status." : components.length ? ready + "/" + components.length + " core components report healthy readiness." + (telemetry ? " API server p99 latency is " + telemetry.api_server.latency_ms.toFixed(1) + "ms. etcd write latency is " + telemetry.etcd.write_latency_ms.toFixed(1) + "ms." : " Additional service telemetry has not been reported.") : "No control plane pods are visible. Managed Kubernetes providers may hide these resources.")}</p></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[["Control plane status", components.length ? ready + " / " + components.length + " Healthy" : "—", "Component readiness"], ["API Server", ratio("kube-apiserver"), responseFor("kube-apiserver")], ["etcd cluster", ratio("etcd"), known(telemetry?.etcd.db_mib, " MiB DB")], ["Kube-Scheduler", ratio("kube-scheduler"), "Ready / desired replicas"], ["Controller Manager", ratio("kube-controller-manager"), "Ready / desired replicas"], ["System pods", String(items.length || "—"), "Visible kube-system pods"]].map(([label, value, foot]) => <div key={label} className="reference-stat"><p className="reference-stat-label">{label}</p><p className="reference-stat-value text-[19px]">{value}</p><p className="reference-stat-foot">{foot}</p></div>)}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
            <ChartPanel title="API Server Request Rate & Latency" subtitle="Request rate & p99 latency" series={telemetry?.series} leftKey="requests" rightKey="api_latency_ms" leftUnit=" req/s" rightUnit="ms" stats={[{ value: known(telemetry?.api_server.requests_per_sec), label: "req/s" }, { value: known(telemetry?.api_server.latency_ms, "ms"), label: "p99" }, { value: known(telemetry?.api_server.error_rate, "%"), label: "Error rate" }, { value: ratio("kube-apiserver"), label: "Ready" }]} />
            <ChartPanel title="etcd Health & Performance" subtitle="DB size & write latency" series={telemetry?.series} leftKey="etcd_mib" rightKey="etcd_latency_ms" leftUnit=" MiB" rightUnit="ms" stats={[{ value: ratio("etcd"), label: "Quorum" }, { value: known(telemetry?.etcd.db_mib), label: "MiB" }, { value: known(telemetry?.etcd.write_latency_ms, "ms"), label: "write" }, { value: telemetry?.etcd.leader || "—", label: "Leader" }]} />
            <ChartPanel title="CoreDNS Performance" subtitle="Query rate & latency" series={telemetry?.series} leftKey="dns_qps" rightKey="dns_latency_ms" leftUnit=" QPS" rightUnit="ms" stats={[{ value: ratio("coredns"), label: "Replicas" }, { value: known(telemetry?.dns.qps), label: "QPS" }, { value: known(telemetry?.dns.latency_ms, "ms"), label: "Latency" }, { value: known(telemetry?.dns.error_rate, "%"), label: "Errors" }]} />
        </div>
        <section className="reference-panel"><h3 className="px-4 pt-4 text-xs font-semibold">Component inventory ({components.length} core components)</h3>
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3"><div className="relative mr-auto min-w-[180px] flex-1 sm:max-w-[270px]"><Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" /><input aria-label="Search components" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search components..." className="inventory-select w-full max-w-none pl-8" /></div><select aria-label="Component namespace" value={namespace} onChange={event => setNamespace(event.target.value)} className="inventory-select"><option value="all">Namespace: All</option>{[...new Set(items.map(item => item.namespace))].map(name => <option key={name}>{name}</option>)}</select><select aria-label="Component status" value={status} onChange={event => setStatus(event.target.value)} className="inventory-select"><option value="all">Status: All</option><option value="healthy">Healthy</option><option value="warning">Needs attention</option></select><ColumnPicker columns={columns} hidden={hidden} onChange={setHidden} /><ExportButton onClick={() => exportCsv("tagent-control-plane.csv", ["Component Name", ...columns.filter(show)], visible.map(item => rowValues(item).filter((_, index) => index === 0 || show(columns[index - 1]))))} /></div>
            <div className="overflow-x-auto"><table className="reference-table min-w-[880px]"><thead><tr><th>Component Name</th>{columns.map(name => show(name) && <th key={name}>{name}</th>)}<th>Actions</th></tr></thead><tbody>{visible.map(item => <tr key={item.namespace + item.name}><td className="font-medium text-slate-800">{item.name}</td>{show("Namespace") && <td>{item.namespace}</td>}{show("Status") && <td><span className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs " + (healthy(item) ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}><span className="h-1.5 w-1.5 rounded-full bg-current" />{healthy(item) ? "Healthy" : "Warning"}</span></td>}{show("Ready Replicas") && <td>{item.ready} / {item.desired}</td>}{show("CPU Usage") && <td>{formatCores(item.cpu)}</td>}{show("Memory Usage") && <td>{formatBytes(item.memory)}</td>}{show("Response / Latency") && <td>{responseFor(item.name)}</td>}{show("AI Health Assessment") && <td>{healthy(item) ? "Healthy · Ready replicas available" : "Review readiness and pod events"}</td>}<td><button onClick={() => setSelected(item)} className="inventory-button">Inspect</button></td></tr>)}{!visible.length && <tr><td colSpan={9} className="py-10 text-center text-slate-500">{loading ? "Loading components..." : "No visible components match these filters."}</td></tr>}</tbody></table></div>
        </section>
    </div>{selected && <div className="fixed inset-0 z-50 flex justify-end"><button aria-label="Close component inspection" className="absolute inset-0 bg-slate-950/25" onClick={() => setSelected(null)} /><aside role="dialog" aria-modal="true" aria-label="Component inspection" className="relative h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-elevated"><div className="flex items-center justify-between"><h3 className="text-base font-semibold">{selected.name}</h3><button aria-label="Close component panel" onClick={() => setSelected(null)} className="rounded p-2 hover:bg-slate-100"><X className="h-4 w-4" /></button></div><p className="mt-1 text-xs text-slate-500">{selected.namespace} · {selected.ready}/{selected.desired} ready</p><div className="mt-5 space-y-3">{selected.pods.map(pod => <div key={pod.name} className="rounded-lg border border-border p-3"><p className="break-all text-sm font-medium">{pod.name}</p><p className="mt-1 text-xs text-slate-500">{pod.detail}</p><p className={"mt-2 flex items-center gap-1 text-xs " + (pod.ready === pod.desired ? "text-emerald-700" : "text-amber-700")}><CheckCircle2 className="h-3 w-3" />{pod.status} · {pod.ready ?? "—"}/{pod.desired ?? "—"} ready</p></div>)}</div><Link href="/logs" className="action-secondary mt-5">Explore component logs <ArrowRight className="h-4 w-4" /></Link></aside></div>}</div>;
}
