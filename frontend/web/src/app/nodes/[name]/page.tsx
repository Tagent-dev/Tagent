"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
    executeRemediation, getNodeCloudInfo, getNodeDetail, getNodeMetrics,
    type MetricsDataPoint, type NodeCloudResponse, type NodeDetail, type NodeMetricsHistory,
} from "@/lib/api";
import {
    Activity, AlertTriangle, ArrowLeft, Box, ChevronDown, Cloud, FileCode2, HardDrive,
    Loader2, RefreshCw, Search, Server, Shield,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
    Card, CopyButton, Empty, KV, Meter, Pill, Stat, Tabs, conditionOk, formatBytes, formatCores,
    nodeAge, nodeHealth, parseQuantity, percentOf, selectClass, timeAgo, type Tone,
} from "@/components/nodes/node-ui";

type Tab = "overview" | "resources" | "pods" | "conditions" | "events" | "metadata" | "cloud" | "yaml";

export default function NodeDetailPage() {
    const params = useParams();
    const nodeName = decodeURIComponent(params.name as string);
    const [node, setNode] = useState<NodeDetail | null>(null);
    const [cloud, setCloud] = useState<NodeCloudResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<Tab>("overview");

    const load = async () => {
        setLoading(true); setError(null);
        try {
            const [d, c] = await Promise.all([getNodeDetail(nodeName), getNodeCloudInfo(nodeName).catch(() => null)]);
            setNode(d); setCloud(c);
        } catch (e) { setError(e instanceof Error ? e.message : "Could not load node"); }
        setLoading(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { void load(); }, [nodeName]);

    if (loading && !node) return <div className="flex h-96 items-center justify-center gap-3 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-indigo-500" />Loading node…</div>;
    if (!node) return <div className="mx-auto max-w-3xl px-6 py-16"><Empty icon={AlertTriangle} title={`Node "${nodeName}" could not be loaded`} hint={error ?? "The discovery service did not return this node."} />
        <div className="mt-4 text-center"><Link href="/nodes" className="text-sm font-medium text-indigo-600 hover:underline">← Back to nodes</Link></div></div>;

    const health = nodeHealth({ status: node.status, unschedulable: node.unschedulable, pressure: node.conditions.filter(c => c.type !== "Ready" && c.status === "True").map(c => c.type) });
    const badConditions = node.conditions.filter(c => !conditionOk(c.type, c.status)).length;
    const warnings = node.events.filter(e => e.type === "Warning").length;

    return <div className="flex-1 overflow-y-auto bg-slate-50/60">
        <div className="mx-auto max-w-7xl space-y-5 px-6 py-5">
            <Link href="/nodes" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"><ArrowLeft className="h-3.5 w-3.5" />Nodes</Link>
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600"><Server className="h-5 w-5" /></span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="truncate font-mono text-lg font-semibold text-slate-900" title={node.name}>{node.name}</h1>
                            <Pill tone={health.tone}>{health.label}</Pill>
                            {node.unschedulable && health.label !== "Cordoned" && <Pill tone="info">Cordoned</Pill>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                            {[node.role, node.instance_type, node.availability_zone || node.region, node.kubernetes_version, `age ${nodeAge(node.created_at, node.age)}`].filter(Boolean).join(" · ")}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => void load()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</button>
                    <NodeActions node={node} onDone={load} />
                </div>
            </header>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="CPU usage" value={node.cpu_used ? `${node.cpu_percent}%` : "n/a"} sub={node.cpu_used ? `${formatCores(parseQuantity(node.cpu_used))} of ${node.cpu_capacity} cores` : "metrics-server not reporting"} tone={node.cpu_percent >= 90 ? "bad" : node.cpu_percent >= 75 ? "warn" : "idle"} />
                <Stat label="Memory usage" value={node.memory_used ? `${node.memory_percent}%` : "n/a"} sub={node.memory_used ? `${formatBytes(parseQuantity(node.memory_used))} of ${formatBytes(parseQuantity(node.memory_capacity))}` : "metrics-server not reporting"} tone={node.memory_percent >= 90 ? "bad" : node.memory_percent >= 75 ? "warn" : "idle"} />
                <Stat label="Pods" value={`${node.pod_count} / ${node.allocatable?.pods ?? node.pod_capacity}`} sub={`${node.pods.filter(p => !["Running", "Succeeded"].includes(p.status)).length} not running`} />
                <Stat label="Conditions" value={badConditions === 0 ? "Healthy" : `${badConditions} failing`} sub={`${warnings} warning event${warnings === 1 ? "" : "s"}`} tone={badConditions ? "bad" : warnings ? "warn" : "ok"} />
            </div>

            <Tabs label="Node sections" value={tab} onChange={setTab} tabs={[
                { key: "overview", label: "Overview" },
                { key: "resources", label: "Resources" },
                { key: "pods", label: "Pods", count: node.pod_count },
                { key: "conditions", label: "Conditions", count: node.conditions.length, alert: badConditions > 0 },
                { key: "events", label: "Events", count: node.events.length, alert: warnings > 0 },
                { key: "metadata", label: "Labels & taints", count: Object.keys(node.labels ?? {}).length },
                { key: "cloud", label: "Cloud" },
                { key: "yaml", label: "YAML" },
            ]} />

            {tab === "overview" && <OverviewTab node={node} goto={setTab} />}
            {tab === "resources" && <ResourcesTab node={node} />}
            {tab === "pods" && <PodsTab pods={node.pods} />}
            {tab === "conditions" && <ConditionsTab node={node} />}
            {tab === "events" && <EventsTab events={node.events} />}
            {tab === "metadata" && <MetadataTab node={node} />}
            {tab === "cloud" && <CloudTab cloud={cloud} node={node} />}
            {tab === "yaml" && <YamlTab node={node} />}
        </div>
    </div>;
}

// ===== Actions (cordon / uncordon / drain through the remediation service) =====

function NodeActions({ node, onDone }: { node: NodeDetail; onDone: () => void }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
    const run = async (action: "cordon-node" | "uncordon-node" | "drain-node", label: string) => {
        setOpen(false);
        const extra = action === "drain-node" ? " Pods will be evicted and rescheduled on other nodes." : "";
        if (!window.confirm(`${label} ${node.name}?${extra}`)) return;
        setBusy(true); setMsg(null);
        try {
            const r = await executeRemediation({ action, target: node.name, namespace: "", dry_run: false, reason: `${label} from node page` });
            // The remediation service decides: run, queue for approval, or block (read-only mode).
            const tone: Tone = r.status === "failed" || r.status === "error" ? "bad" : r.status === "blocked" || r.status === "pending-approval" ? "warn" : "ok";
            setMsg({ tone, text: r.message || `${label}: ${r.status}` });
            onDone();
        } catch (e) { setMsg({ tone: "bad", text: e instanceof Error ? e.message : `${label} failed` }); }
        setBusy(false);
    };
    return <div className="relative">
        <button onClick={() => setOpen(o => !o)} disabled={busy} aria-haspopup="menu" aria-expanded={open}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Actions<ChevronDown className="h-4 w-4" /></button>
        {open && <div role="menu" className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
            {node.unschedulable
                ? <MenuItem onClick={() => run("uncordon-node", "Uncordon")} title="Uncordon" hint="Allow new pods to schedule" />
                : <MenuItem onClick={() => run("cordon-node", "Cordon")} title="Cordon" hint="Stop new pods from scheduling" />}
            <MenuItem onClick={() => run("drain-node", "Drain")} title="Drain" hint="Cordon and evict pods (respects PDBs)" danger />
        </div>}
        {msg && <p role="status" className={`absolute right-0 top-11 z-10 w-72 rounded-lg px-3 py-2 text-xs shadow ${msg.tone === "bad" ? "bg-red-50 text-red-700" : msg.tone === "warn" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
            {msg.text}<button onClick={() => setMsg(null)} aria-label="Dismiss" className="ml-2 opacity-60 hover:opacity-100">×</button></p>}
    </div>;
}

function MenuItem({ title, hint, onClick, danger }: { title: string; hint: string; onClick: () => void; danger?: boolean }) {
    return <button role="menuitem" onClick={onClick} className="block w-full px-3 py-2 text-left hover:bg-slate-50">
        <span className={`block text-sm font-medium ${danger ? "text-red-600" : "text-slate-800"}`}>{title}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
    </button>;
}

// ===== Overview =====

function OverviewTab({ node, goto }: { node: NodeDetail; goto: (t: Tab) => void }) {
    const warnings = node.events.filter(e => e.type === "Warning").slice(0, 4);
    const failing = node.conditions.filter(c => !conditionOk(c.type, c.status));
    const topPods = [...node.pods].sort((a, b) => (parseQuantity(b.cpu) ?? 0) - (parseQuantity(a.cpu) ?? 0)).slice(0, 6);
    return <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
            <Card title="System">
                <KV items={[
                    { label: "Internal IP", value: node.internal_ip, mono: true },
                    { label: "External IP", value: node.external_ip, mono: true },
                    { label: "Pod CIDR", value: node.pod_cidrs?.join(", ") || node.pod_cidr, mono: true },
                    { label: "OS image", value: node.os },
                    { label: "Kernel", value: node.kernel, mono: true },
                    { label: "Architecture", value: node.architecture, mono: true },
                    { label: "Container runtime", value: node.container_runtime, mono: true },
                    { label: "Kubelet", value: node.kubelet?.version ?? node.kubernetes_version, mono: true },
                    { label: "Kube-proxy", value: node.kubelet?.kube_proxy, mono: true },
                    { label: "Instance type", value: node.instance_type, mono: true },
                    { label: "Zone", value: node.availability_zone },
                    { label: "Provider ID", value: node.provider_id, mono: true },
                ]} />
            </Card>
            <Card title="Allocated resources" action={<button onClick={() => goto("resources")} className="text-xs font-medium text-indigo-600 hover:underline">Details</button>}>
                <AllocationMeters node={node} />
            </Card>
            <Card title="Top pods by CPU request" action={<button onClick={() => goto("pods")} className="text-xs font-medium text-indigo-600 hover:underline">All {node.pod_count} pods</button>}>
                {topPods.length === 0 ? <p className="text-sm text-slate-500">No pods on this node.</p>
                    : <ul className="divide-y divide-slate-100">{topPods.map(p => <li key={p.namespace + p.name} className="flex items-center gap-3 py-2">
                        <PodStatus status={p.status} />
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-800" title={p.name}>{p.name}</span>
                        <span className="font-mono text-xs text-slate-500">{p.namespace}</span>
                        <span className="w-16 text-right font-mono text-xs text-slate-700">{p.cpu || "—"}</span>
                    </li>)}</ul>}
            </Card>
        </div>
        <div className="space-y-4">
            <Card title="Health">
                {failing.length === 0 ? <p className="text-sm text-emerald-700">All {node.conditions.length} conditions are healthy.</p>
                    : <ul className="space-y-2">{failing.map(c => <li key={c.type} className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2">
                        <p className="text-xs font-semibold text-red-800">{c.type}</p><p className="mt-0.5 text-xs text-red-800/80">{c.reason}: {c.message}</p></li>)}</ul>}
                <div className="mt-3 flex flex-wrap gap-1.5">{node.conditions.map(c => <Pill key={c.type} tone={conditionOk(c.type, c.status) ? "ok" : "bad"}>{c.type}</Pill>)}</div>
            </Card>
            <Card title="Recent warnings" action={<button onClick={() => goto("events")} className="text-xs font-medium text-indigo-600 hover:underline">All events</button>}>
                {warnings.length === 0 ? <p className="text-sm text-slate-500">No warning events.</p>
                    : <ul className="space-y-2">{warnings.map((e, i) => <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                        <p className="text-xs font-semibold text-amber-900">{e.reason} <span className="font-mono font-normal text-amber-700">×{e.count} · {timeAgo(e.last)}</span></p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-amber-900/80">{e.message}</p></li>)}</ul>}
            </Card>
            <Card title="Taints">
                {node.taints.length === 0 ? <p className="text-sm text-slate-500">None. Any pod can schedule here.</p>
                    : <ul className="space-y-1">{node.taints.map((t, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-xs">
                        <span className="truncate text-slate-800">{t.key}{t.value ? `=${t.value}` : ""}</span><span className="text-amber-700">{t.effect}</span></li>)}</ul>}
            </Card>
        </div>
    </div>;
}

function AllocationMeters({ node }: { node: NodeDetail }) {
    const a = node.allocated;
    const allocMem = parseQuantity(node.allocatable?.memory ?? node.memory_capacity);
    const allocPods = parseInt(node.allocatable?.pods ?? node.pod_capacity) || null;
    return <div className="grid gap-5 sm:grid-cols-2">
        <Meter label="CPU requests" percent={a?.cpu_requests_percent ?? null} detail={`${a?.cpu_requests ?? "—"} of ${node.allocatable?.cpu ?? node.cpu_capacity} allocatable`} />
        <Meter label="CPU limits" percent={a?.cpu_limits_percent ?? null} detail={`${a?.cpu_limits ?? "—"} (can exceed 100%)`} tone={a && a.cpu_limits_percent > 100 ? "warn" : undefined} />
        <Meter label="Memory requests" percent={a?.memory_requests_percent ?? null} detail={`${formatBytes(parseQuantity(a?.memory_requests))} of ${formatBytes(allocMem)}`} />
        <Meter label="Memory limits" percent={a?.memory_limits_percent ?? null} detail={`${formatBytes(parseQuantity(a?.memory_limits))} (can exceed 100%)`} tone={a && a.memory_limits_percent > 100 ? "warn" : undefined} />
        <Meter label="Pods" percent={percentOf(node.pod_count, allocPods)} detail={`${node.pod_count} of ${allocPods ?? "—"} pods`} />
        <Meter label="Live CPU usage" percent={node.cpu_used ? node.cpu_percent : null} detail={node.cpu_used ? `${formatCores(parseQuantity(node.cpu_used))} from metrics-server` : "metrics-server not reporting"} />
    </div>;
}

// ===== Resources (capacity, allocatable, allocated, live charts) =====

function ResourcesTab({ node }: { node: NodeDetail }) {
    const [range, setRange] = useState("1h");
    const [data, setData] = useState<NodeMetricsHistory | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    useEffect(() => {
        let live = true; setState("loading");
        getNodeMetrics(node.name, range).then(d => { if (live) { setData(d); setState("ready"); } }).catch(() => live && setState("error"));
        return () => { live = false; };
    }, [node.name, range]);
    const rows = [
        { r: "CPU", cap: node.cpu_capacity, alloc: node.allocatable?.cpu, req: node.allocated?.cpu_requests, lim: node.allocated?.cpu_limits, used: node.cpu_used },
        { r: "Memory", cap: formatBytes(parseQuantity(node.memory_capacity)), alloc: formatBytes(parseQuantity(node.allocatable?.memory)), req: formatBytes(parseQuantity(node.allocated?.memory_requests)), lim: formatBytes(parseQuantity(node.allocated?.memory_limits)), used: node.memory_used ? formatBytes(parseQuantity(node.memory_used)) : "" },
        { r: "Pods", cap: node.pod_capacity, alloc: node.allocatable?.pods, req: String(node.pod_count), lim: "", used: String(node.pod_count) },
        { r: "Ephemeral storage", cap: formatBytes(parseQuantity(node.ephemeral_storage)), alloc: formatBytes(parseQuantity(node.allocatable?.ephemeral_storage)), req: "", lim: "", used: "" },
    ];
    return <div className="space-y-4">
        <Card title="Capacity and allocation">
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    {["Resource", "Capacity", "Allocatable", "Requests", "Limits", "Used now"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{rows.map(x => <tr key={x.r} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2.5 font-medium text-slate-800">{x.r}</td>
                    {[x.cap, x.alloc, x.req, x.lim, x.used].map((v, i) => <td key={i} className="px-3 py-2.5 font-mono text-xs text-slate-700">{v && v !== "—" ? v : <span className="text-slate-400">—</span>}</td>)}
                </tr>)}</tbody>
            </table></div>
            <p className="mt-3 text-xs text-slate-500">Disk usage per node needs node-exporter in Prometheus; it appears in the charts below when scraped.</p>
        </Card>
        <Card title="Allocated resources"><AllocationMeters node={node} /></Card>
        <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Utilization history</h3>
            <div className="flex gap-1" role="group" aria-label="Time range">{["1h", "3h", "12h", "1d", "3d", "1w"].map(r =>
                <button key={r} onClick={() => setRange(r)} aria-pressed={range === r}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${range === r ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{r}</button>)}</div>
        </div>
        {state === "loading" && <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map(i => <div key={i} className="h-52 animate-pulse rounded-xl bg-slate-100" />)}</div>}
        {state === "error" && <Empty icon={Activity} title="Metrics history is unavailable" hint="The monitoring service or Prometheus is not reachable from the gateway." />}
        {state === "ready" && data && <div className="grid gap-4 md:grid-cols-2">
            <Chart title="CPU utilization" data={data.cpu_utilization} color="#4275dd" unit="%" />
            <Chart title="Memory utilization" data={data.memory_utilization} color="#8b5cf6" unit="%" />
            <Chart title="Network in" data={data.network_in_bytes} color="#0ea5e9" unit=" B/s" />
            <Chart title="Network out" data={data.network_out_bytes} color="#10b981" unit=" B/s" />
            <Chart title="Disk read IOPS" data={data.disk_read_iops} color="#f59e0b" unit="" />
            <Chart title="Disk write IOPS" data={data.disk_write_iops} color="#ef4444" unit="" />
            <Chart title="Disk usage" data={data.disk_usage_percent} color="#64748b" unit="%" />
            <Chart title="CPU credit balance (burstable instances)" data={data.cpu_credit_balance} color="#14b8a6" unit="" />
        </div>}
    </div>;
}

function Chart({ title, data, color, unit }: { title: string; data: MetricsDataPoint[]; color: string; unit: string }) {
    const points = (data ?? []).map(d => ({ t: new Date(d.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), v: Math.round(d.value * 100) / 100 }));
    const id = `g${color.slice(1)}`;
    return <Card title={title}>
        {points.length === 0 ? <div className="flex h-36 items-center justify-center text-xs text-slate-500">No data. Prometheus is not reporting this series for the node.</div>
            : <div className="h-40"><ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.25} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} interval="preserveStartEnd" minTickGap={30} />
                    <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} width={44} />
                    <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12 }} formatter={v => [`${v}${unit}`, title]} />
                    <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${id})`} dot={false} animationDuration={300} />
                </AreaChart>
            </ResponsiveContainer></div>}
    </Card>;
}

// ===== Pods =====

function PodStatus({ status }: { status: string }) {
    const tone: Tone = status === "Running" || status === "Succeeded" ? "ok" : status === "Pending" || status === "ContainerCreating" ? "warn" : "bad";
    return <Pill tone={tone}>{status}</Pill>;
}

function PodsTab({ pods }: { pods: NodeDetail["pods"] }) {
    const [q, setQ] = useState("");
    const [ns, setNs] = useState("");
    const [status, setStatus] = useState("");
    const namespaces = useMemo(() => Array.from(new Set(pods.map(p => p.namespace))).sort(), [pods]);
    const statuses = useMemo(() => Array.from(new Set(pods.map(p => p.status))).sort(), [pods]);
    const shown = pods.filter(p => (!ns || p.namespace === ns) && (!status || p.status === status) && (!q || `${p.name} ${p.owner ?? ""}`.toLowerCase().includes(q.toLowerCase())));
    if (pods.length === 0) return <Empty icon={Box} title="No pods on this node" />;
    return <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search pods or owners" aria-label="Search pods" className={`${selectClass} w-full pl-8`} /></div>
            <select value={ns} onChange={e => setNs(e.target.value)} aria-label="Namespace" className={selectClass}><option value="">All namespaces</option>{namespaces.map(n => <option key={n}>{n}</option>)}</select>
            <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status" className={selectClass}><option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select>
            <span className="text-xs text-slate-500">{shown.length} of {pods.length}</span>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                {["Pod", "Namespace", "Status", "Owner", "CPU req", "Mem req", "Restarts", "QoS", "Pod IP", "Age"].map(h => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{shown.map(p => <tr key={p.namespace + p.name} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="max-w-[260px] truncate px-3 py-2 font-mono text-xs text-slate-900" title={p.name}>{p.name}</td>
                <td className="px-3 py-2 font-mono text-xs text-slate-600">{p.namespace}</td>
                <td className="px-3 py-2"><PodStatus status={p.status} /></td>
                <td className="max-w-[180px] truncate px-3 py-2 font-mono text-xs text-slate-600" title={p.owner}>{p.owner || "—"}</td>
                <td className="px-3 py-2 font-mono text-xs text-slate-700">{p.cpu || "—"}</td>
                <td className="px-3 py-2 font-mono text-xs text-slate-700">{p.memory ? formatBytes(parseQuantity(p.memory)) : "—"}</td>
                <td className={`px-3 py-2 font-mono text-xs ${p.restarts > 5 ? "font-semibold text-red-600" : p.restarts > 0 ? "text-amber-700" : "text-slate-600"}`}>{p.restarts}</td>
                <td className="px-3 py-2 text-xs text-slate-600">{p.qos || "—"}</td>
                <td className="px-3 py-2 font-mono text-xs text-slate-600">{p.pod_ip || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{p.age}</td>
            </tr>)}</tbody>
        </table></div>
    </Card>;
}

// ===== Conditions =====

const CONDITION_HELP: Record<string, string> = {
    Ready: "Kubelet is healthy and the node accepts pods.",
    MemoryPressure: "Node memory is low; kubelet may evict pods.",
    DiskPressure: "Disk capacity is low on the node's root or image filesystem.",
    PIDPressure: "Too many processes are running on the node.",
    NetworkUnavailable: "The node's network is not configured correctly.",
};

function ConditionsTab({ node }: { node: NodeDetail }) {
    return <div className="space-y-4">
        <Card>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    {["Condition", "Status", "Reason", "Message", "Last heartbeat", "Last transition"].map(h => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{node.conditions.map(c => <tr key={c.type} className="border-b border-slate-100 align-top last:border-0">
                    <td className="px-3 py-2.5"><p className="font-medium text-slate-900">{c.type}</p><p className="text-xs text-slate-500">{CONDITION_HELP[c.type] ?? ""}</p></td>
                    <td className="px-3 py-2.5"><Pill tone={conditionOk(c.type, c.status) ? "ok" : "bad"}>{c.status}</Pill></td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700">{c.reason || "—"}</td>
                    <td className="max-w-[360px] px-3 py-2.5 text-xs text-slate-600">{c.message || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500" title={c.last_heartbeat}>{timeAgo(c.last_heartbeat)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500" title={c.last_transition}>{timeAgo(c.last_transition)}</td>
                </tr>)}</tbody>
            </table></div>
        </Card>
        <Card title="Kubelet">
            <KV items={[
                { label: "Kubelet version", value: node.kubelet?.version ?? node.kubernetes_version, mono: true },
                { label: "Kube-proxy", value: node.kubelet?.kube_proxy, mono: true },
                { label: "Kubelet port", value: node.kubelet?.port, mono: true },
                { label: "Last heartbeat", value: timeAgo(node.conditions.find(c => c.type === "Ready")?.last_heartbeat) },
                { label: "Machine ID", value: node.kubelet?.machine_id, mono: true },
                { label: "System UUID", value: node.kubelet?.system_uuid, mono: true },
                { label: "Boot ID", value: node.kubelet?.boot_id, mono: true },
                { label: "Schedulable", value: node.unschedulable ? "No (cordoned)" : "Yes" },
            ]} />
        </Card>
    </div>;
}

// ===== Events (timeline) =====

function EventsTab({ events }: { events: NodeDetail["events"] }) {
    const [type, setType] = useState("");
    const sorted = [...events].sort((a, b) => new Date(b.last).getTime() - new Date(a.last).getTime()).filter(e => !type || e.type === type);
    if (events.length === 0) return <Empty icon={Activity} title="No recent events for this node" hint="Kubernetes keeps events for about an hour by default." />;
    return <Card title="Event timeline" action={<select value={type} onChange={e => setType(e.target.value)} aria-label="Event type" className={selectClass}>
        <option value="">All types</option><option>Warning</option><option>Normal</option></select>}>
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
            {sorted.map((e, i) => <li key={i} className="relative">
                <span className={`absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${e.type === "Warning" ? "bg-amber-500" : "bg-emerald-500"}`} aria-hidden />
                <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-semibold text-slate-900">{e.reason}</span>
                    <Pill tone={e.type === "Warning" ? "warn" : "ok"}>{e.type}</Pill>
                    {e.count > 1 && <span className="font-mono text-xs text-slate-500">×{e.count}</span>}
                    <span className="text-xs text-slate-500" title={e.last}>{timeAgo(e.last)}</span>
                    {e.component && <span className="font-mono text-xs text-slate-400">{e.component}</span>}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{e.message}</p>
            </li>)}
        </ol>
    </Card>;
}

// ===== Labels, annotations, taints =====

function KeyValueTable({ data, empty }: { data: Record<string, string>; empty: string }) {
    const [q, setQ] = useState("");
    const entries = Object.entries(data ?? {}).sort(([a], [b]) => a.localeCompare(b)).filter(([k, v]) => !q || `${k}=${v}`.toLowerCase().includes(q.toLowerCase()));
    if (Object.keys(data ?? {}).length === 0) return <p className="text-sm text-slate-500">{empty}</p>;
    return <>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filter" aria-label="Filter" className={`${selectClass} mb-2 w-full`} />
        <div className="max-h-80 overflow-y-auto"><table className="w-full text-left"><tbody>{entries.map(([k, v]) => <tr key={k} className="border-b border-slate-100 align-top last:border-0">
            <td className="w-2/5 break-all py-1.5 pr-3 font-mono text-xs text-indigo-700">{k}</td>
            <td className="break-all py-1.5 font-mono text-xs text-slate-700">{v || <span className="text-slate-400">(empty)</span>}</td>
        </tr>)}</tbody></table></div>
    </>;
}

function MetadataTab({ node }: { node: NodeDetail }) {
    return <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Labels (${Object.keys(node.labels ?? {}).length})`}><KeyValueTable data={node.labels} empty="No labels." /></Card>
        <Card title={`Annotations (${Object.keys(node.annotations ?? {}).length})`}><KeyValueTable data={node.annotations} empty="No annotations." /></Card>
        <Card title="Taints" className="lg:col-span-2">
            {node.taints.length === 0 ? <p className="text-sm text-slate-500">No taints. Pods need no tolerations to schedule here.</p>
                : <table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    {["Key", "Value", "Effect", "Pods need"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                    <tbody>{node.taints.map((t, i) => <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="px-3 py-2 font-mono text-xs text-slate-900">{t.key}</td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-700">{t.value || "—"}</td>
                        <td className="px-3 py-2"><Pill tone={t.effect === "NoExecute" ? "bad" : "warn"}>{t.effect}</Pill></td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-600">{`tolerations: [{key: "${t.key}", operator: "${t.value ? "Equal" : "Exists"}"${t.value ? `, value: "${t.value}"` : ""}, effect: "${t.effect}"}]`}</td>
                    </tr>)}</tbody></table>}
        </Card>
        <Card title={`Cached images (${node.image_count})`} className="lg:col-span-2">
            {node.images.length === 0 ? <p className="text-sm text-slate-500">No images reported.</p>
                : <ul className="grid max-h-60 gap-1 overflow-y-auto sm:grid-cols-2">{node.images.map((img, i) => <li key={i} className="truncate font-mono text-xs text-slate-600" title={img}>{img}</li>)}</ul>}
        </Card>
    </div>;
}

// ===== Cloud (AWS EC2 today; other clouds report unavailable) =====

function CloudTab({ cloud, node }: { cloud: NodeCloudResponse | null; node: NodeDetail }) {
    const inst = cloud?.available ? cloud.instance : undefined;
    if (!inst) return <Empty icon={Cloud} title={cloud?.message || "Cloud instance details are unavailable"}
        hint={`Tagent reads instance details from AWS EC2 for EKS nodes. ${node.provider_id ? `Provider ID: ${node.provider_id}` : "This node has no provider ID."}`} />;
    const check = (s: string) => (s === "passed" || s === "ok" ? "ok" : "bad") as Tone;
    return <div className="space-y-4">
        <Card title="Instance" action={<div className="flex gap-1.5"><Pill tone={check(inst.status_checks.system)}>System {inst.status_checks.system}</Pill><Pill tone={check(inst.status_checks.instance)}>Instance {inst.status_checks.instance}</Pill></div>}>
            <KV items={[
                { label: "Instance ID", value: inst.instance_id, mono: true }, { label: "Type", value: inst.instance_type, mono: true },
                { label: "State", value: inst.state }, { label: "Lifecycle", value: inst.lifecycle },
                { label: "vCPUs", value: inst.vcpus }, { label: "Architecture", value: inst.architecture },
                { label: "AMI", value: inst.ami_name || inst.ami_id, mono: true }, { label: "Launched", value: inst.launch_time ? new Date(inst.launch_time).toLocaleString() : "" },
                { label: "IAM role", value: inst.iam_role, mono: true }, { label: "Zone", value: inst.availability_zone },
                { label: "Monitoring", value: inst.monitoring }, { label: "EBS optimized", value: inst.ebs_optimized ? "Yes" : "No" },
            ]} />
        </Card>
        <Card title="Network">
            <KV items={[
                { label: "VPC", value: inst.vpc_name ? `${inst.vpc_name} (${inst.vpc_id})` : inst.vpc_id, mono: true }, { label: "Subnet", value: inst.subnet_id, mono: true },
                { label: "Private IP", value: inst.private_ip, mono: true }, { label: "Public IP", value: inst.public_ip, mono: true },
                { label: "Private DNS", value: inst.private_dns, mono: true }, { label: "Public DNS", value: inst.public_dns, mono: true },
            ]} />
            {inst.security_groups?.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{inst.security_groups.map(sg => <span key={sg.id} className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700 ring-1 ring-inset ring-slate-200"><Shield className="h-3 w-3 text-indigo-500" />{sg.name} · {sg.id}</span>)}</div>}
        </Card>
        {inst.volumes?.length > 0 && <Card title={`Volumes (${inst.volumes.length})`}>
            <table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                {["Volume", "Device", "Size", "Type", "IOPS", "Encrypted"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{inst.volumes.map(v => <tr key={v.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2 font-mono text-xs"><HardDrive className="mr-1 inline h-3 w-3 text-slate-400" />{v.id}</td>
                    <td className="px-3 py-2 font-mono text-xs">{v.device}</td><td className="px-3 py-2 font-mono text-xs">{v.size_gb} GiB</td>
                    <td className="px-3 py-2 text-xs">{v.type}</td><td className="px-3 py-2 font-mono text-xs">{v.iops || "—"}</td>
                    <td className="px-3 py-2"><Pill tone={v.encrypted ? "ok" : "warn"}>{v.encrypted ? "Yes" : "No"}</Pill></td>
                </tr>)}</tbody></table>
        </Card>}
        {Object.keys(inst.tags ?? {}).length > 0 && <Card title="Instance tags"><KeyValueTable data={inst.tags} empty="" /></Card>}
    </div>;
}

// ===== YAML =====

function YamlTab({ node }: { node: NodeDetail }) {
    if (!node.yaml) return <Empty icon={FileCode2} title="YAML is not available" hint="This discovery build does not return the Node manifest. Upgrade the discovery service." />;
    const lines = node.yaml.split("\n");
    return <Card title="Node manifest" action={<CopyButton text={node.yaml} label="Copy YAML" />}>
        <p className="mb-2 text-xs text-slate-500">Read-only. managedFields and the image list are omitted. Equivalent to <code className="font-mono">kubectl get node {node.name} -o yaml</code>.</p>
        <pre className="max-h-[600px] overflow-auto rounded-lg bg-slate-50 py-3 font-mono text-xs leading-5 text-slate-800 ring-1 ring-inset ring-slate-200">
            {lines.map((l, i) => <div key={i} className="flex"><span className="w-10 shrink-0 select-none pr-3 text-right text-slate-400">{i + 1}</span><span className="whitespace-pre">{l}</span></div>)}
        </pre>
    </Card>;
}

