"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronDown, ChevronUp, Cpu, MemoryStick, RefreshCw, Search, Server, X } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ColumnPicker, ExportButton, exportCsv } from "@/components/ui/InventoryControls";
import { getMetricsSummary, getNodeDetail, getNodes, type MetricsSummary, type NodeDetail, type NodeInfo } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
    Card, Empty, KV, Meter, Pill, Stat, conditionOk, formatBytes, formatCores, nodeHealth, parseQuantity, percentOf, selectClass,
} from "./node-ui";

type Row = NodeInfo & {
    cpuPct: number | null; memPct: number | null; reqCpuPct: number | null; reqMemPct: number | null;
    podPct: number | null; health: ReturnType<typeof nodeHealth>;
};
type SortKey = "name" | "status" | "cpu" | "memory" | "pods" | "age";

const STATUS_FILTERS = ["all", "ready", "notready", "pressure", "cordoned"] as const;

function toRow(n: NodeInfo, m: MetricsSummary["node_metrics"]): Row {
    const metric = m?.find(x => x.node === n.name);
    const cpuCap = parseQuantity(n.cpu_allocatable || n.cpu_capacity);
    const memCap = parseQuantity(n.memory_allocatable || n.memory_capacity);
    // Live usage: Prometheus first, then metrics-server values from discovery.
    const cpuPct = metric ? Math.round(metric.cpu_percent) : percentOf(parseQuantity(n.cpu_used), cpuCap);
    const memPct = metric ? Math.round(metric.memory_percent) : percentOf(parseQuantity(n.memory_used), memCap);
    return {
        ...n, cpuPct, memPct,
        reqCpuPct: percentOf(parseQuantity(n.cpu_requests), cpuCap),
        reqMemPct: percentOf(parseQuantity(n.memory_requests), memCap),
        podPct: percentOf(n.pod_count, parseInt(n.pod_capacity) || null),
        health: nodeHealth(n),
    };
}

export function NodesOverview() {
    const [nodes, setNodes] = useState<NodeInfo[] | null>(null);
    const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [updated, setUpdated] = useState<Date | null>(null);
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>("all");
    const [role, setRole] = useState("all");
    const [zone, setZone] = useState("all");
    const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
    const [selected, setSelected] = useState<string | null>(null);
    const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
    const inventoryColumns = ["Status", "Role", "Instance Type", "Zone", "CPU Allocatable", "Memory Allocatable", "Pods", "AI Health Analysis"];
    const showColumn = (name: string) => !hiddenColumns.includes(name);
    const sortColumns: Partial<Record<string, SortKey>> = { Status: "status", "CPU Allocatable": "cpu", "Memory Allocatable": "memory", Pods: "pods" };

    const load = useCallback(async () => {
        try {
            const [n, m] = await Promise.all([getNodes(), getMetricsSummary().catch(() => null)]);
            setNodes(n ?? []); setMetrics(m); setError(null); setUpdated(new Date());
        } catch (e) {
            setError(e instanceof Error ? e.message : "Discovery service not reachable");
            setNodes(prev => prev ?? []);
        }
    }, []);
    useEffect(() => { void load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

    const rows = useMemo(() => (nodes ?? []).map(n => toRow(n, metrics?.node_metrics ?? null)), [nodes, metrics]);
    const roles = useMemo(() => Array.from(new Set(rows.map(r => r.role))).sort(), [rows]);
    const zones = useMemo(() => Array.from(new Set(rows.map(r => r.zone).filter(Boolean) as string[])).sort(), [rows]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const out = rows.filter(r => {
            if (q && !`${r.name} ${r.internal_ip} ${r.instance_type ?? ""} ${r.zone ?? ""}`.toLowerCase().includes(q)) return false;
            if (role !== "all" && r.role !== role) return false;
            if (zone !== "all" && r.zone !== zone) return false;
            if (status === "ready" && r.status !== "Ready") return false;
            if (status === "notready" && r.status === "Ready") return false;
            if (status === "pressure" && !(r.pressure?.length)) return false;
            if (status === "cordoned" && !r.unschedulable) return false;
            return true;
        });
        const val = (r: Row): number | string => ({
            name: r.name, status: r.health.label, cpu: r.cpuPct ?? -1, memory: r.memPct ?? -1, pods: r.pod_count,
            age: r.created_at ? -new Date(r.created_at).getTime() : 0,
        })[sort.key];
        return out.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
    }, [rows, query, role, zone, status, sort]);

    // Cluster totals from allocatable (what pods can actually use).
    const totals = useMemo(() => {
        const sum = (f: (r: Row) => number | null) => rows.reduce<number | null>((acc, r) => { const v = f(r); return v === null ? acc : (acc ?? 0) + v; }, null);
        const cpu = sum(r => parseQuantity(r.cpu_allocatable || r.cpu_capacity));
        const mem = sum(r => parseQuantity(r.memory_allocatable || r.memory_capacity));
        return {
            cpu, mem,
            cpuReq: sum(r => parseQuantity(r.cpu_requests)), memReq: sum(r => parseQuantity(r.memory_requests)),
            pods: rows.reduce((a, r) => a + r.pod_count, 0), podCap: rows.reduce((a, r) => a + (parseInt(r.pod_capacity) || 0), 0),
        };
    }, [rows]);

    const ready = rows.filter(r => r.status === "Ready").length;
    const notReady = rows.length - ready;
    const pressured = rows.filter(r => r.pressure?.length).length;
    const cordoned = rows.filter(r => r.unschedulable).length;
    const clusterCpu = metrics?.cluster_cpu_percent ?? null;
    const clusterMem = metrics?.cluster_memory_percent ?? null;

    const toggleSort = (key: SortKey) => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }));
    const loading = nodes === null;

    return <div className="workspace-page">
        <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 className="page-heading">Nodes</h1>
                <p className="mt-1.5 text-xs text-slate-500">Cluster nodes inventory, allocatable capacity, resource pressure, and scheduling metrics.</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
                {updated && <span>Updated {updated.toLocaleTimeString()}</span>}
                <button onClick={() => void load()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                    <RefreshCw className="h-3.5 w-3.5" />Refresh
                </button>
            </div>
        </header>

        {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />Node data is unavailable: {error}. Start the discovery service or check the gateway.
        </div>}

        {!!rows.length && <div className="reference-insight"><Cpu className="h-4 w-4 shrink-0 text-indigo-500" /><p><strong>AI SRE Insight</strong> · {pressured ? "Node '" + rows.find(row => row.pressure?.length)?.name + "' reports " + rows.find(row => row.pressure?.length)?.pressure?.join(" and ") + ". " : ""}{ready}/{rows.length} nodes ready. <Link href="/cluster-health" className="font-medium text-indigo-700 hover:underline">View detailed node analysis →</Link></p></div>}
        {/* KPI row */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Total nodes" value={loading ? "…" : String(rows.length)} sub={`${roles.length} role${roles.length === 1 ? "" : "s"} · ${zones.length || "no"} zone${zones.length === 1 ? "" : "s"}`} />
            <Stat label="Ready" value={loading ? "…" : `${ready}/${rows.length}`} sub={notReady ? `${notReady} NotReady` : "All nodes ready"} tone={notReady ? "bad" : "ok"} />
            <Stat label="Needs attention" value={loading ? "…" : String(pressured + cordoned)} sub={`${pressured} pressure · ${cordoned} cordoned`} tone={pressured ? "warn" : "idle"} />
            <Stat label="CPU allocatable" value={formatCores(totals.cpu)} sub={totals.cpuReq !== null ? `${formatCores(totals.cpuReq)} requested (${percentOf(totals.cpuReq, totals.cpu)}%)` : "Requests unknown"} />
            <Stat label="Memory allocatable" value={formatBytes(totals.mem)} sub={totals.memReq !== null ? `${formatBytes(totals.memReq)} requested (${percentOf(totals.memReq, totals.mem)}%)` : "Requests unknown"} />
            <Stat label="Pods" value={`${totals.pods}`} sub={totals.podCap ? `of ${totals.podCap} capacity` : "Capacity unknown"} />
        </div>

        {/* Utilization + distribution */}
        <div className="grid gap-3 xl:grid-cols-3 lg:grid-cols-2">
            <Card title="Cluster utilization" action={<span className="text-xs text-slate-500">Live usage vs. scheduled requests</span>}>
                <div className="space-y-3">
                    <Meter label="CPU usage" percent={clusterCpu === null ? null : Math.round(clusterCpu)} detail={clusterCpu === null ? "Prometheus not reachable, so live usage is unknown" : "Prometheus, cluster-wide"} />
                    <Meter label="CPU requests" percent={percentOf(totals.cpuReq, totals.cpu)} detail={`${formatCores(totals.cpuReq)} of ${formatCores(totals.cpu)} allocatable`} tone="info" />
                    <Meter label="Memory usage" percent={clusterMem === null ? null : Math.round(clusterMem)} detail={clusterMem === null ? "Prometheus not reachable, so live usage is unknown" : "Prometheus, cluster-wide"} />
                    <Meter label="Memory requests" percent={percentOf(totals.memReq, totals.mem)} detail={`${formatBytes(totals.memReq)} of ${formatBytes(totals.mem)} allocatable`} tone="info" />
                    <Meter label="Pod slots" percent={percentOf(totals.pods, totals.podCap || null)} detail={`${totals.pods} of ${totals.podCap || "—"} pods`} tone="info" />
                </div>
            </Card>
            <Card title="CPU requests by node" action={<span className="text-xs text-slate-500">% of allocatable</span>}>
                <div className="flex h-[185px] flex-col justify-center gap-3.5 overflow-y-auto">
                    {rows.slice(0, 12).map(row => <div key={row.name} className="flex items-center gap-2"><span className="w-[100px] shrink-0 truncate text-xs text-slate-600" title={row.name}>{row.name}</span><div className="relative h-3.5 flex-1 overflow-hidden rounded-sm bg-slate-100"><div className={"h-full " + ((row.reqCpuPct || 0) >= 75 ? "bg-amber-500" : "bg-blue-600")} style={{ width: Math.min(100, row.reqCpuPct || 0) + "%" }} />{row.reqMemPct !== null && <span title={"Memory requests " + row.reqMemPct + "%"} className="absolute inset-y-0 w-1 border-x border-white bg-violet-500" style={{ left: Math.min(98, row.reqMemPct) + "%" }} />}</div><span className="w-8 text-right text-xs font-medium">{row.reqCpuPct === null ? "—" : row.reqCpuPct + "%"}</span></div>)}
                    {!rows.length && <p className="text-center text-xs text-slate-500">No nodes to chart.</p>}
                </div>
                <div className="mt-2 flex flex-wrap justify-center gap-3 text-xs text-slate-500"><span><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-blue-600" />CPU requests</span><span><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-violet-500" />Memory requests</span><span><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />≥75%</span></div>
            </Card>
            <Distribution rows={rows} onPick={(k, v) => { if (k === "zone") setZone(v); if (k === "role") setRole(v); if (k === "type") setQuery(v); }} />
        </div>

        <section className="reference-panel">
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-3">
                <h2 className="mr-auto text-xs font-semibold text-slate-900">Node inventory ({shown.length}/{rows.length})</h2>
                <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name, IP, type, zone..." aria-label="Search nodes" className="inventory-select w-[210px] max-w-none pl-8" /></div>
                <select aria-label="Status" value={status} onChange={event => setStatus(event.target.value as typeof status)} className="inventory-select"><option value="all">Status: All</option><option value="ready">Ready</option><option value="notready">NotReady</option><option value="pressure">Under pressure</option><option value="cordoned">Cordoned</option></select>
                <select aria-label="Role" value={role} onChange={event => setRole(event.target.value)} className="inventory-select"><option value="all">Role: All</option>{roles.map(value => <option key={value}>{value}</option>)}</select>
                <select aria-label="Zone" value={zone} onChange={event => setZone(event.target.value)} className="inventory-select"><option value="all">Zone: All</option>{zones.map(value => <option key={value}>{value}</option>)}</select>
                <ColumnPicker columns={inventoryColumns} hidden={hiddenColumns} onChange={setHiddenColumns} />
                <ExportButton onClick={() => exportCsv("tagent-nodes.csv", ["Node Name / IP", ...inventoryColumns.filter(showColumn)], shown.map(row => [row.name, row.health.label, row.role, row.instance_type || "—", row.zone || "—", row.cpuPct === null ? "—" : row.cpuPct + "%", row.memPct === null ? "—" : row.memPct + "%", row.pod_count + "/" + row.pod_capacity, row.pressure?.join(", ") || "Healthy · Stable"].filter((_, index) => index === 0 || showColumn(inventoryColumns[index - 1]))))} />
            </div>
            <div className="overflow-x-auto"><table className="reference-table min-w-[900px]">
                <thead><tr><Th k="name" sort={sort} onSort={toggleSort}>Node Name / IP</Th>{inventoryColumns.map(column => showColumn(column) && (sortColumns[column] ? <Th key={column} k={sortColumns[column]!} sort={sort} onSort={toggleSort}>{column}</Th> : <th key={column}>{column}</th>))}<th>Actions</th></tr></thead>
                <tbody>{shown.map(row => <tr key={row.name} className={row.pressure?.length ? "bg-amber-50/20" : ""}>
                    <td><button onClick={() => setSelected(row.name)} className="max-w-[230px] truncate text-left font-medium text-slate-900 hover:text-indigo-700">{row.name}</button><p className="mt-0.5 text-xs text-slate-400">{row.internal_ip}</p></td>
                    {showColumn("Status") && <td><Pill tone={row.health.tone}>{row.health.label}</Pill></td>}
                    {showColumn("Role") && <td>{row.role}</td>}
                    {showColumn("Instance Type") && <td className="whitespace-nowrap">{row.instance_type || "—"}</td>}
                    {showColumn("Zone") && <td className="whitespace-nowrap">{row.zone || "—"}</td>}
                    {showColumn("CPU Allocatable") && <td className="whitespace-nowrap">{row.cpuPct === null ? "—" : row.cpuPct + "%"} <span className="text-slate-500">({formatCores(parseQuantity(row.cpu_used))} / {formatCores(parseQuantity(row.cpu_allocatable || row.cpu_capacity))})</span></td>}
                    {showColumn("Memory Allocatable") && <td className="whitespace-nowrap">{row.memPct === null ? "—" : row.memPct + "%"} <span className="text-slate-500">({formatBytes(parseQuantity(row.memory_used))} / {formatBytes(parseQuantity(row.memory_allocatable || row.memory_capacity))})</span></td>}
                    {showColumn("Pods") && <td className="whitespace-nowrap">{row.pod_count} / {row.pod_capacity}</td>}
                    {showColumn("AI Health Analysis") && <td className={row.pressure?.length ? "text-amber-700" : ""}>{row.pressure?.length ? row.pressure.join(" · ") : row.unschedulable ? "Cordoned · Scheduling disabled" : row.status === "Ready" ? "Healthy · Stable" : "Readiness needs attention"}</td>}
                    <td><button onClick={() => setSelected(row.name)} className="inventory-button">Inspect</button></td>
                </tr>)}{!shown.length && <tr><td colSpan={11} className="py-10 text-center text-slate-500">{loading ? "Loading node inventory..." : "No nodes match these filters."}</td></tr>}</tbody>
            </table></div>
            <footer className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs text-slate-500"><span>Source: discovery · {shown.length} of {rows.length} nodes</span><span>Refreshes every 15 seconds</span></footer>
        </section>

        {selected && <NodeQuickView name={selected} row={rows.find(r => r.name === selected)} onClose={() => setSelected(null)} />}
    </div>;
}

/** Node counts by zone, instance type and role. Clicking a bar filters the inventory. */
function Distribution({ rows, onPick }: { rows: Row[]; onPick: (kind: "zone" | "type" | "role", value: string) => void }) {
    const [by, setBy] = useState<"zone" | "type" | "role">("zone");
    const key = (row: Row) => (by === "zone" ? row.zone || row.region : by === "type" ? row.instance_type : row.role) || "unknown";
    const counts = Object.entries(rows.reduce<Record<string, number>>((acc, row) => { acc[key(row)] = (acc[key(row)] || 0) + 1; return acc; }, {}));
    const colors = ["#356de6", "#8060e8", "#18b38c", "#eda52d", "#38a4c5"];
    return <Card title="Distribution" action={<select aria-label="Group nodes by" value={by} onChange={event => setBy(event.target.value as typeof by)} className="inventory-select"><option value="zone">By zone</option><option value="type">By instance type</option><option value="role">By role</option></select>}>
        {counts.length ? <div className="relative h-[223px]">
            <ResponsiveContainer width="100%" height="100%"><PieChart>
                <Pie isAnimationActive={false} data={counts.map(([name, value]) => ({ name, value }))} dataKey="value" nameKey="name" cx="50%" cy="48%" innerRadius={49} outerRadius={72} startAngle={90} endAngle={-270} paddingAngle={1} label={({ name, percent }) => String(name).replace("us-east-", "use-") + " " + ((percent || 0) * 100).toFixed(0) + "%"} labelLine={{ stroke: "#94a3b8", strokeWidth: 0.7 }} style={{ fontSize: 9, cursor: "pointer" }} onClick={(_, index) => counts[index]?.[0] !== "unknown" && onPick(by, counts[index][0])}>
                    {counts.map(([name], index) => <Cell key={name} fill={colors[index % colors.length]} />)}
                </Pie><Tooltip contentStyle={{ fontSize: 11, borderRadius: 7, border: "1px solid #e1e6ee" }} />
            </PieChart></ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-2"><span className="text-xl font-semibold">{rows.length}</span><span className="mt-0.5 text-xs text-slate-500">Total Nodes</span></div>
        </div> : <p className="py-16 text-center text-xs text-slate-500">No node distribution available.</p>}
    </Card>;
}

function Th({ k, sort, onSort, children }: { k: SortKey; sort: { key: SortKey; dir: 1 | -1 }; onSort: (k: SortKey) => void; children: React.ReactNode }) {
    const active = sort.key === k;
    return <th className="px-3 py-2.5" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
        <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            {children}{active && (sort.dir === 1 ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
        </button>
    </th>;
}

/** Right-side drawer: the details an engineer checks before opening the full page. */
function NodeQuickView({ name, row, onClose }: { name: string; row?: Row; onClose: () => void }) {
    const [detail, setDetail] = useState<NodeDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let live = true;
        setDetail(null); setError(null);
        getNodeDetail(name).then(d => live && setDetail(d)).catch(e => live && setError(e instanceof Error ? e.message : "Could not load node"));
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => { live = false; window.removeEventListener("keydown", onKey); };
    }, [name, onClose]);

    const health = row?.health ?? (detail ? nodeHealth({ status: detail.status, unschedulable: detail.unschedulable }) : null);
    const warnings = (detail?.events ?? []).filter(e => e.type === "Warning");

    return <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Node ${name}`}>
        <div className="absolute inset-0 bg-slate-900/20 animate-fade-in" onClick={onClose} />
        <aside className="relative flex h-full w-full max-w-[560px] flex-col border-l border-slate-200 bg-white shadow-xl animate-fade-in motion-reduce:animate-none">
            <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600"><Server className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate font-mono text-sm font-semibold text-slate-900" title={name}>{name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">{health && <Pill tone={health.tone}>{health.label}</Pill>}<span className="text-xs text-slate-500">{detail?.role ?? row?.role}</span></div>
                </div>
                <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </header>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                {!detail && !error && <div className="space-y-2">{[0, 1, 2, 3].map(i => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>}
                {detail && <>
                    <section className="grid grid-cols-2 gap-3">
                        <QuickMeter icon={Cpu} label="CPU" used={detail.cpu_used ? detail.cpu_percent : null} detail={`${detail.cpu_used || "—"} used · ${detail.allocated?.cpu_requests ?? "—"} req · ${detail.allocatable?.cpu ?? detail.cpu_capacity} alloc`} req={detail.allocated?.cpu_requests_percent ?? null} />
                        <QuickMeter icon={MemoryStick} label="Memory" used={detail.memory_used ? detail.memory_percent : null} detail={`${formatBytes(parseQuantity(detail.memory_used))} used · ${formatBytes(parseQuantity(detail.allocated?.memory_requests))} req`} req={detail.allocated?.memory_requests_percent ?? null} />
                    </section>
                    <section>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Conditions</h3>
                        <div className="flex flex-wrap gap-1.5">{detail.conditions.map(c => <Pill key={c.type} tone={conditionOk(c.type, c.status) ? "ok" : "bad"}>{c.type}</Pill>)}</div>
                    </section>
                    <section>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">System</h3>
                        <KV items={[
                            { label: "Internal IP", value: detail.internal_ip, mono: true }, { label: "External IP", value: detail.external_ip, mono: true },
                            { label: "Kubelet", value: detail.kubernetes_version, mono: true }, { label: "Runtime", value: detail.container_runtime, mono: true },
                            { label: "OS image", value: detail.os }, { label: "Kernel", value: detail.kernel, mono: true },
                            { label: "Instance type", value: detail.instance_type, mono: true }, { label: "Zone", value: detail.availability_zone },
                            { label: "Pods", value: `${detail.pod_count} / ${detail.allocatable?.pods ?? detail.pod_capacity}`, mono: true },
                        ]} />
                    </section>
                    <section>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Taints</h3>
                        {detail.taints.length === 0 ? <p className="text-sm text-slate-500">None. Any pod can be scheduled here.</p>
                            : <ul className="space-y-1">{detail.taints.map((t, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-xs"><span className="truncate text-slate-800">{t.key}{t.value ? `=${t.value}` : ""}</span><span className="text-amber-700">{t.effect}</span></li>)}</ul>}
                    </section>
                    <section>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent warnings</h3>
                        {warnings.length === 0 ? <p className="text-sm text-slate-500">No warning events for this node.</p>
                            : <ul className="space-y-2">{warnings.slice(0, 4).map((e, i) => <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2"><p className="text-xs font-semibold text-amber-900">{e.reason} <span className="font-mono font-normal text-amber-700">×{e.count}</span></p><p className="mt-0.5 line-clamp-2 text-xs text-amber-900/80">{e.message}</p></li>)}</ul>}
                    </section>
                </>}
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-3">
                <button onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Close</button>
                <Link href={`/nodes/${encodeURIComponent(name)}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white hover:bg-indigo-500">Open node<ArrowUpRight className="h-4 w-4" /></Link>
            </footer>
        </aside>
    </div>;
}

function QuickMeter({ icon: Icon, label, used, req, detail }: { icon: React.ComponentType<{ className?: string }>; label: string; used: number | null; req: number | null; detail: string }) {
    return <div className="rounded-lg border border-slate-200 p-3">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><Icon className="h-3.5 w-3.5" />{label}</p>
        <p className="mt-1 font-mono text-xl font-semibold text-slate-900">{used === null ? "n/a" : `${used}%`}<span className="ml-1.5 text-xs font-normal text-slate-500">req {req === null ? "—" : `${req}%`}</span></p>
        <p className="mt-1 truncate font-mono text-xs text-slate-500" title={detail}>{detail}</p>
    </div>;
}
