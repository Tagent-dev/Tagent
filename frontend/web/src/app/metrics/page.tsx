"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, Cpu, HardDrive, MemoryStick, RefreshCw, Server, WifiOff } from "lucide-react";
import { getMetricsSummary, type MetricsSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

function number(value: number | undefined, unit = "", digits = 1) {
    return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) + unit : "—";
}

function memory(value: number) {
    if (!Number.isFinite(value)) return "—";
    if (value >= 1024 ** 3) return (value / 1024 ** 3).toFixed(2) + " GiB";
    return (value / 1024 ** 2).toFixed(1) + " MiB";
}

export default function MetricsPage() {
    const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            setMetrics(await getMetricsSummary());
            setError(null);
        } catch (error) {
            setError(error instanceof Error ? error.message : "Metrics are unavailable");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, [load]);

    const nodes = metrics?.node_metrics ?? [];
    const pods = metrics?.pod_metrics ?? [];
    const alerts = metrics?.alerts ?? [];

    return (
        <div className="scrollbar min-h-0 flex-1 overflow-y-auto bg-background">
            <div className="workspace-page">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="page-heading">Metrics explorer</h2><p className="mt-1.5 text-sm text-slate-500">Cluster, node, and workload resource utilization from Prometheus.</p></div>
                    <button onClick={load} disabled={refreshing} className="action-secondary"><RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />Refresh</button>
                </div>
                {error && <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="status"><WifiOff className="h-4 w-4 shrink-0" />{metrics ? "Showing the last successful snapshot." : "Prometheus metrics unavailable."} {error}</div>}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <MetricCard label="Cluster CPU" icon={Cpu} value={metrics?.cluster_cpu_percent} />
                    <MetricCard label="Cluster memory" icon={MemoryStick} value={metrics?.cluster_memory_percent} />
                    <div className="flex flex-col rounded-xl border border-border bg-white p-5 shadow-card">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><AlertTriangle className="h-5 w-5" /></span>
                        <p className="mt-3 text-xs font-medium text-slate-500">Prometheus alerts</p><p className="mt-1 text-[30px] font-semibold leading-none tracking-tight text-slate-900">{metrics ? alerts.length : "—"}</p>
                        <Link href="/alert-rules" className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-medium text-indigo-600 hover:text-indigo-700">Alert rules <ArrowRight className="h-3.5 w-3.5" /></Link>
                    </div>
                </div>
                <section className="overflow-hidden rounded-xl border border-border bg-white shadow-card">
                    <div className="border-b border-border px-5 py-4"><h3 className="panel-heading">Node utilization</h3><p className="mt-1 text-xs text-slate-500">Latest reported values across nodes</p></div>
                    {nodes.length ? <div className="overflow-x-auto"><table className="w-full min-w-[570px] text-left text-sm"><thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-5 py-3">Node</th><th className="px-5 py-3">CPU</th><th className="px-5 py-3">Memory</th><th className="px-5 py-3">Disk</th></tr></thead><tbody className="divide-y divide-border">{nodes.map(node => <tr key={node.node} className="hover:bg-slate-50"><td className="px-5 py-3 font-medium"><Link className="text-indigo-700 hover:underline" href={"/nodes/" + encodeURIComponent(node.node)}>{node.node}</Link></td><td className="px-5 py-3"><MetricBar value={node.cpu_percent} /></td><td className="px-5 py-3"><MetricBar value={node.memory_percent} /></td><td className="px-5 py-3"><MetricBar value={node.disk_percent} /></td></tr>)}</tbody></table></div> : <Empty label={loading ? "Loading node metrics…" : "No node metrics reported"} icon={Server} />}
                </section>
                <section className="overflow-hidden rounded-xl border border-border bg-white shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4"><div><h3 className="panel-heading">Workload utilization</h3><p className="mt-1 text-xs text-slate-500">CPU and memory reported per pod</p></div><Link href="/pods" className="text-xs font-medium text-indigo-600">Workloads <ArrowRight className="inline h-3.5 w-3.5" /></Link></div>
                    {pods.length ? <div className="scrollbar max-h-[420px] overflow-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-5 py-3">Pod</th><th className="px-5 py-3">Namespace</th><th className="px-5 py-3 text-right">CPU cores</th><th className="px-5 py-3 text-right">Memory</th></tr></thead><tbody className="divide-y divide-border">{pods.map(pod => <tr key={pod.namespace + "/" + pod.pod} className="hover:bg-slate-50"><td className="px-5 py-3 font-medium text-slate-800">{pod.pod}</td><td className="px-5 py-3 font-mono text-xs text-slate-600">{pod.namespace}</td><td className="px-5 py-3 text-right font-mono text-xs">{number(pod.cpu_cores, "", 3)}</td><td className="px-5 py-3 text-right font-mono text-xs">{memory(pod.memory_bytes)}</td></tr>)}</tbody></table></div> : <Empty label={loading ? "Loading pod metrics…" : "No pod metrics reported"} icon={Activity} />}
                </section>
                <section className="overflow-hidden rounded-xl border border-border bg-white shadow-card">
                    <div className="border-b border-border px-5 py-4"><h3 className="panel-heading">Active alerts</h3></div>
                    {alerts.length ? <div className="divide-y divide-border">{alerts.map((alert, index) => <div key={index} className="flex items-start gap-3 px-5 py-4"><span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", alert.severity === "critical" ? "bg-red-500" : "bg-amber-500")} /><div><p className="text-sm font-medium text-slate-900">{alert.name}</p><p className="mt-1 text-xs text-slate-500">{alert.message}</p></div><span className="ml-auto shrink-0 text-xs capitalize text-slate-500">{alert.severity}</span></div>)}</div> : <Empty label={metrics ? "No active alerts reported" : "Waiting for alert data"} icon={AlertTriangle} />}
                </section>
            </div>
        </div>
    );
}

function MetricCard({ label, value, icon: Icon }: { label: string; value?: number; icon: typeof Activity }) {
    return <div className="rounded-xl border border-border bg-white p-5 shadow-card"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600"><Icon className="h-5 w-5" /></span><p className="mt-3 text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-[30px] font-semibold leading-none tracking-tight text-slate-900">{number(value, "%")}</p><div className="mt-5"><MetricBar value={value} hideValue /></div></div>;
}

function MetricBar({ value, hideValue = false }: { value?: number; hideValue?: boolean }) {
    const available = typeof value === "number" && Number.isFinite(value);
    const width = available ? Math.min(100, Math.max(0, value)) : 0;
    return <div className="flex items-center gap-2"><div className="h-2 min-w-[64px] flex-1 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", width >= 85 ? "bg-orange-500" : "bg-indigo-500")} style={{ width: width + "%" }} /></div>{!hideValue && <span className="w-[46px] shrink-0 text-right font-mono text-xs text-slate-600">{number(value, "%")}</span>}</div>;
}

function Empty({ label, icon: Icon }: { label: string; icon: typeof Activity }) {
    return <div className="flex min-h-[130px] flex-col items-center justify-center gap-2 px-4 py-7 text-center text-sm text-slate-500"><Icon className="h-6 w-6 text-slate-400" />{label}</div>;
}
