"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, RefreshCw, Search, X, XCircle } from "lucide-react";
import { getNodes, getNodeDetail, type NodeCondition, type NodeDetail, type NodeInfo } from "@/lib/api";
import { ColumnPicker, ExportButton, exportCsv } from "@/components/ui/InventoryControls";
import { timeAgo } from "@/components/nodes/node-ui";

const conditionTypes = ["Ready", "MemoryPressure", "DiskPressure", "PIDPressure", "NetworkUnavailable"] as const;
type Row = { node: NodeInfo; detail: NodeDetail | null };
function condition(row: Row, type: string): NodeCondition | undefined { return row.detail?.conditions.find(item => item.type === type); }
function problematic(row: Row) {
    return conditionTypes.some(type => { const value = condition(row, type)?.status; return value !== undefined && (type === "Ready" ? value !== "True" : value === "True"); });
}
function ConditionCell({ value, ready = false }: { value?: string; ready?: boolean }) {
    const unknown = !value || value === "Unknown";
    const bad = !unknown && (ready ? value !== "True" : value === "True");
    const Icon = unknown ? CircleHelp : bad ? ready ? XCircle : AlertTriangle : CheckCircle2;
    return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icon className={"h-3 w-3 " + (unknown ? "text-slate-400" : bad ? "text-amber-600" : ready ? "text-emerald-600" : "text-slate-400")} />{value || "Unknown"}</span>;
}

export default function ClusterHealthPage() {
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("all");
    const [filterCondition, setFilterCondition] = useState("all");
    const [severity, setSeverity] = useState("all");
    const [pool, setPool] = useState("all");
    const [onlyProblems, setOnlyProblems] = useState(false);
    const [hidden, setHidden] = useState<string[]>([]);
    const [selected, setSelected] = useState<Row | null>(null);
    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            const nodes = await getNodes();
            const details = await Promise.all(nodes.map(node => getNodeDetail(node.name).catch(() => null)));
            setRows(nodes.map((node, index) => ({ node, detail: details[index] })));
            setError(details.some(item => !item) ? "Some condition details are unavailable. Those values are shown as Unknown." : "");
        } catch (error) { setError(error instanceof Error ? error.message : "Node conditions unavailable"); }
        finally { setLoading(false); setRefreshing(false); }
    }, []);
    useEffect(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]);
    const visible = useMemo(() => rows.filter(row =>
        (!query || (row.node.name + row.node.internal_ip).toLowerCase().includes(query.toLowerCase())) &&
        (status === "all" || condition(row, "Ready")?.status === status) &&
        (filterCondition === "all" || condition(row, filterCondition)?.status === "True") &&
        (pool === "all" || row.node.role === pool) &&
        (!onlyProblems || problematic(row)) &&
        (severity === "all" || (severity === "warning" ? problematic(row) : !problematic(row) && !!row.detail))
    ), [rows, query, status, filterCondition, pool, onlyProblems, severity]);
    const troubled = rows.filter(problematic);
    const ready = rows.filter(row => condition(row, "Ready")?.status === "True").length;
    const columns = ["Role", ...conditionTypes, "Last Transition", "AI Health Analysis"];
    const show = (name: string) => !hidden.includes(name);
    const cellValues = (row: Row) => [row.node.name, row.node.role, ...conditionTypes.map(type => condition(row, type)?.status || "Unknown"), condition(row, "Ready")?.last_transition || "", problematic(row) ? "Needs attention" : row.detail ? "Healthy" : "Unknown"];
    return <div className="scrollbar min-h-0 flex-1 overflow-y-auto"><div className="workspace-page">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="page-heading">Node conditions</h2><p className="mt-1.5 text-xs text-slate-500">Cluster-scoped resources · Real-time health signals, pressure checks, and condition analysis across {rows.length || "all"} nodes.</p></div><button onClick={load} disabled={refreshing} className="action-secondary"><RefreshCw className={"h-3.5 w-3.5 " + (refreshing ? "animate-spin" : "")} />Refresh</button></header>
        {error && <p role="status" className="reference-insight warning"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</p>}
        {!loading && <div className={"reference-insight " + (troubled.length ? "warning" : "")}>
            {troubled.length ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
            <div><p><strong>AI SRE {troubled.length ? "Alert" : "Insight"}</strong> · {troubled.length ? "Node '" + troubled[0].node.name + "' has conditions that need attention." : rows.length ? ready + "/" + rows.length + " nodes report Ready. Review condition details below." : "Waiting for node discovery."}</p>{troubled.length > 0 && <button onClick={() => setSelected(troubled[0])} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-700">{troubled.length} affected nodes · View diagnosis <ArrowRight className="h-3 w-3" /></button>}</div>
        </div>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {["Overall Node Health", ...conditionTypes.slice(1)].map((label, index) => {
                const type = conditionTypes[index];
                const known = rows.filter(row => condition(row, type)?.status && condition(row, type)?.status !== "Unknown").length;
                const count = index === 0 ? ready : rows.filter(row => condition(row, type)?.status === "True").length;
                return <div key={label} className="reference-stat"><p className="reference-stat-label">{label.replace(/([a-z])([A-Z])/g, "$1 $2")}</p><p className="reference-stat-value">{loading || !known ? "—" : count}<span className="ml-1 text-sm font-normal text-slate-500">/ {rows.length}{index === 0 ? " Ready" : ""}</span></p>
                    {index === 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: rows.length ? ready / rows.length * 100 + "%" : "0%" }} /></div>}
                    <p className={"reference-stat-foot flex items-center gap-1 " + (index && count ? "text-amber-700" : "")}>{index ? count ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : null}{!known ? "Waiting for conditions" : index === 0 ? (ready / rows.length * 100).toFixed(1) + "% Healthy" : count ? count + " warning" : "Normal"}{known < rows.length && known > 0 ? " · " + (rows.length - known) + " unknown" : ""}</p>
                </div>;
            })}
        </div>
        <section className="reference-panel">
            <div className="space-y-3 border-b border-border p-3"><div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1 sm:max-w-[230px]"><Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" /><input aria-label="Search node conditions" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search node conditions..." className="inventory-select w-full max-w-none pl-8" /></div>
                <select aria-label="Filter readiness" className="inventory-select" value={status} onChange={event => setStatus(event.target.value)}><option value="all">Status: All</option><option value="True">Ready</option><option value="False">NotReady</option><option value="Unknown">Unknown</option></select>
                <select aria-label="Filter condition" className="inventory-select" value={filterCondition} onChange={event => setFilterCondition(event.target.value)}><option value="all">Condition: All</option>{conditionTypes.slice(1).map(type => <option key={type}>{type}</option>)}</select>
                <select aria-label="Filter severity" className="inventory-select" value={severity} onChange={event => setSeverity(event.target.value)}><option value="all">Severity: All</option><option value="warning">Needs attention</option><option value="healthy">Healthy</option></select>
                <select aria-label="Node pool" className="inventory-select" value={pool} onChange={event => setPool(event.target.value)}><option value="all">Node Pool: All</option>{[...new Set(rows.map(row => row.node.role))].map(role => <option key={role}>{role}</option>)}</select>
                <div className="ml-auto flex gap-2"><ColumnPicker columns={columns} hidden={hidden} onChange={setHidden} /><ExportButton onClick={() => exportCsv("tagent-node-conditions.csv", ["Node", ...columns.filter(show)], visible.map(row => cellValues(row).filter((_, index) => index === 0 || show(columns[index - 1]))))} /></div>
            </div><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><label className="flex items-center gap-2 text-slate-800"><input type="checkbox" checked={onlyProblems} onChange={event => setOnlyProblems(event.target.checked)} className="accent-indigo-600" />Show problematic conditions only</label><span>Refreshes every 30 seconds</span></div></div>
            <div className="overflow-x-auto"><table className="reference-table min-w-[960px]"><thead><tr><th>Node Name / IP</th>{show("Role") && <th>Role</th>}{conditionTypes.map(type => show(type) && <th key={type}>{type}</th>)}{show("Last Transition") && <th>Last Transition</th>}{show("AI Health Analysis") && <th>AI Health Analysis</th>}<th>Actions</th></tr></thead>
                <tbody>{visible.map(row => <tr key={row.node.name} className={problematic(row) ? "bg-amber-50/20" : ""}><td className="min-w-[130px] whitespace-nowrap"><Link href={"/nodes/" + encodeURIComponent(row.node.name)} className="font-medium text-slate-800 hover:text-indigo-700">{row.node.name}</Link><p className="mt-0.5 text-xs text-slate-400">{row.node.internal_ip}</p></td>{show("Role") && <td>{row.node.role}</td>}{conditionTypes.map(type => show(type) && <td key={type}><ConditionCell value={condition(row, type)?.status} ready={type === "Ready"} /><p className="mt-0.5 text-xs text-slate-500">{condition(row, type)?.status === "Unknown" ? "unknown" : type !== "Ready" && condition(row, type)?.status === "False" ? "normal" : ""}</p></td>)}{show("Last Transition") && <td className="whitespace-nowrap text-slate-600">{timeAgo(condition(row, "Ready")?.last_transition)}</td>}{show("AI Health Analysis") && <td className={problematic(row) ? "text-amber-700" : "text-slate-700"}>{problematic(row) ? "Needs attention · " + conditionTypes.filter(type => type === "Ready" ? condition(row, type)?.status === "False" : condition(row, type)?.status === "True").join(", ") : row.detail ? "Healthy · 0 issues" : "Awaiting condition details"}</td>}<td><button onClick={() => setSelected(row)} className="inventory-button">Diagnose</button></td></tr>)}
                {!visible.length && <tr><td colSpan={10} className="py-12 text-center text-slate-500">{loading ? "Loading node conditions..." : "No nodes match these filters."}</td></tr>}</tbody></table></div>
            <footer className="px-3 py-2 text-xs text-slate-500">Source: discovery · Showing {visible.length} of {rows.length} nodes</footer>
        </section>
    </div>
    {selected && <div className="fixed inset-0 z-50 flex justify-end"><button aria-label="Close diagnosis" className="absolute inset-0 bg-slate-950/25" onClick={() => setSelected(null)} /><aside role="dialog" aria-modal="true" aria-label="Node diagnosis" className="relative h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-elevated"><header className="flex items-center justify-between gap-3"><h3 className="text-base font-semibold">Node diagnosis</h3><button aria-label="Close diagnosis panel" onClick={() => setSelected(null)} className="rounded p-2 hover:bg-slate-100"><X className="h-4 w-4" /></button></header><p className="mt-1 font-mono text-xs text-slate-500">{selected.node.name}</p><div className="mt-5 space-y-3">{conditionTypes.map(type => { const value = condition(selected, type); return <div key={type} className="rounded-lg border border-border p-3"><div className="flex justify-between text-xs font-medium"><span>{type}</span><ConditionCell value={value?.status} ready={type === "Ready"} /></div><p className="mt-2 text-xs leading-relaxed text-slate-500">{value?.message || "Condition details are unavailable."}</p>{value?.reason && <p className="mt-1 text-xs text-slate-700">{value.reason}</p>}</div>; })}</div><Link href={"/nodes/" + encodeURIComponent(selected.node.name)} className="action-primary mt-5">Open full node details <ArrowRight className="h-4 w-4" /></Link></aside></div>}
    </div>;
}
