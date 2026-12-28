"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Clock3, Loader2, RefreshCw, Search, WifiOff } from "lucide-react";
import { getIncidents, type Incident } from "@/lib/api";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { cn } from "@/lib/utils";

const severityOrder: Record<Incident["severity"], number> = { critical: 0, high: 1, medium: 2, low: 3 };

export default function IncidentsPage() {
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState<"all" | "active" | "resolved">("all");
    const [severity, setSeverity] = useState("all");

    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            const data = await getIncidents();
            setIncidents(data.incidents || []);
            setError(null);
        } catch (error) {
            setError(error instanceof Error ? error.message : "Unable to load incidents");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load();
        const interval = setInterval(load, 10000);
        return () => clearInterval(interval);
    }, [load]);

    const active = incidents.filter(incident => incident.status !== "resolved");
    const resolved = incidents.filter(incident => incident.status === "resolved");
    const stats = [
        { label: "Open incidents", value: active.length, icon: Clock3, tone: "text-indigo-600 bg-indigo-50" },
        { label: "Critical open", value: active.filter(incident => incident.severity === "critical").length, icon: AlertCircle, tone: "text-red-600 bg-red-50" },
        { label: "High severity open", value: active.filter(incident => incident.severity === "high").length, icon: AlertTriangle, tone: "text-amber-700 bg-amber-50" },
        { label: "Resolved", value: resolved.length, icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50" },
    ];
    const visible = useMemo(() => {
        const search = query.trim().toLowerCase();
        return incidents.filter(incident => {
            const matchesStatus = status === "all" || (status === "resolved" ? incident.status === "resolved" : incident.status !== "resolved");
            return matchesStatus && (severity === "all" || incident.severity === severity)
                && [incident.title, incident.id, incident.namespace, incident.service, incident.rootCause].join(" ").toLowerCase().includes(search);
        }).sort((a, b) => Number(a.status === "resolved") - Number(b.status === "resolved") || severityOrder[a.severity] - severityOrder[b.severity] || new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
    }, [incidents, query, severity, status]);

    return (
        <div className="scrollbar min-h-0 flex-1 overflow-y-auto bg-background">
            <div className="workspace-page">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="page-heading">Incident center</h2><p className="mt-1.5 text-sm text-slate-500">Triage operational failures and follow investigations through recovery.</p></div>
                    <div className="flex items-center gap-2">
                        <Link href="/timeline" className="action-secondary"><Clock3 className="h-4 w-4" />Timeline</Link>
                        <button onClick={load} disabled={refreshing} className="action-secondary"><RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />Refresh</button>
                    </div>
                </div>
                {error && <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><WifiOff className="mt-0.5 h-4 w-4 shrink-0" />{incidents.length ? "Showing the last successful incident snapshot." : "Monitoring is temporarily unavailable."} {error}</div>}
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {stats.map(stat => <div key={stat.label} className="flex min-w-0 flex-col rounded-xl border border-border bg-white p-4 shadow-card">
                        <span className={cn("mb-3 flex h-9 w-9 items-center justify-center rounded-lg", stat.tone)}><stat.icon className="h-[18px] w-[18px]" /></span>
                        <p className="text-xs font-medium text-slate-500">{stat.label}</p><p className="mt-1.5 text-[28px] font-semibold leading-none tracking-tight text-slate-950">{loading || (error && !incidents.length) ? "—" : stat.value}</p>
                    </div>)}
                </div>

                <section className="overflow-hidden rounded-xl border border-border bg-white shadow-card">
                    <div className="flex flex-col items-stretch justify-between gap-3 border-b border-border px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center">
                        <div className="flex w-fit items-center rounded-lg bg-slate-100 p-1" role="group" aria-label="Incident status">
                            {([{ id: "all", label: "All" }, { id: "active", label: "Open" }, { id: "resolved", label: "Resolved" }] as const).map(tab => <button key={tab.id} onClick={() => setStatus(tab.id)} aria-pressed={status === tab.id} className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition-colors", status === tab.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>{tab.label}</button>)}
                        </div>
                        <div className="flex min-w-0 flex-1 items-center gap-2 sm:justify-end">
                            <div className="relative min-w-0 flex-1 sm:min-w-[130px] sm:max-w-[280px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search incidents" placeholder="Search incidents..." className="search-input h-9 w-full rounded-lg pl-9 pr-3 text-sm" /></div>
                            <select value={severity} onChange={event => setSeverity(event.target.value)} aria-label="Filter by severity" className="h-9 rounded-lg border border-border bg-white px-2 text-xs font-medium text-slate-700"><option value="all">All severities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
                        </div>
                    </div>
                    <div className="border-b border-border bg-slate-50/60 px-4 py-2 text-xs font-medium text-slate-500">{loading ? "Connecting to monitoring…" : visible.length + (visible.length === 1 ? " incident" : " incidents")}</div>
                    {loading ? <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading incidents</div>
                        : visible.length === 0 ? <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
                            <span className={cn("flex h-12 w-12 items-center justify-center rounded-xl", error ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-600")}>{error ? <WifiOff className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}</span>
                            <h3 className="mt-4 text-base font-semibold text-slate-900">{error ? "Incident data unavailable" : incidents.length ? "No matching incidents" : "All systems clear"}</h3>
                            <p className="mt-1.5 max-w-sm text-sm text-slate-500">{error ? "Tagent will reconnect automatically." : incidents.length ? "Try a different search or severity filter." : "No incidents have been reported by monitoring."}</p>
                        </div> : <div className="divide-y divide-border">{visible.map(incident => <IncidentRow key={incident.id} incident={incident} />)}</div>}
                </section>
            </div>
        </div>
    );
}

function IncidentRow({ incident }: { incident: Incident }) {
    const severity = Object.prototype.hasOwnProperty.call(severityOrder, incident.severity) ? incident.severity : "info";
    const timestamp = new Date(incident.startedAt);
    return (
        <Link href={"/incidents/" + encodeURIComponent(incident.id)} className="group block transition-colors hover:bg-indigo-50/35">
            <article className="flex items-start gap-3 px-4 py-4 sm:gap-4 sm:px-5">
                <span className={cn("hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg sm:flex", incident.severity === "critical" ? "bg-red-50 text-red-600" : incident.status === "resolved" ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-700")}><AlertTriangle className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={severity} /><span className="text-xs capitalize text-slate-500">{incident.status}</span></div>
                    <h3 className="mt-2 text-sm font-semibold leading-snug text-slate-900 group-hover:text-indigo-700">{incident.title}</h3>
                    <p className="mt-1 truncate font-mono text-xs text-slate-500">{incident.namespace}/{incident.service}</p>
                    {incident.rootCause && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">{incident.rootCause}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                    <div className="hidden text-right md:block"><p className="text-xs text-slate-500">Started</p><p className="mt-1 text-xs font-medium text-slate-700">{Number.isNaN(timestamp.getTime()) ? "—" : timestamp.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p></div>
                    <ChevronRight className="mt-1 h-4 w-4 text-slate-400 group-hover:text-indigo-600" />
                </div>
            </article>
        </Link>
    );
}
