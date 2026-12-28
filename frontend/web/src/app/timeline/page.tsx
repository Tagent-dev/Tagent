"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot, CheckCircle2, Loader2, RefreshCw, Wrench } from "lucide-react";
import { getIncidents, getNightGuardianReports, getRemediationHistory, type Incident, type NightGuardianReport, type RemediationResult } from "@/lib/api";

type Entry =
    | { kind: "incident"; at: number; incident: Incident }
    | { kind: "action"; at: number; action: RemediationResult }
    | { kind: "agent"; at: number; report: NightGuardianReport };

function when(ms: number): string {
    return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function toMs(v: string | undefined): number {
    const t = v ? Date.parse(v) : NaN;
    return Number.isNaN(t) ? 0 : t;
}

const SEVERITY_DOT: Record<string, string> = {
    critical: "bg-red-500", high: "bg-orange-500", medium: "bg-amber-500", low: "bg-blue-500",
};

export default function TimelinePage() {
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [actions, setActions] = useState<RemediationResult[]>([]);
    const [reports, setReports] = useState<NightGuardianReport[]>([]);
    const [failed, setFailed] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [show, setShow] = useState<"all" | "incident" | "action" | "agent">("all");

    const load = useCallback(async () => {
        const [inc, rem, ng] = await Promise.allSettled([getIncidents(), getRemediationHistory(), getNightGuardianReports()]);
        const missing: string[] = [];
        if (inc.status === "fulfilled") setIncidents(inc.value.incidents || []); else missing.push("Monitoring (incidents)");
        if (rem.status === "fulfilled") setActions(rem.value.history || []); else missing.push("Remediation (actions)");
        if (ng.status === "fulfilled") setReports(ng.value.reports || []); else missing.push("Night Guardian (AI agent)");
        setFailed(missing);
        setLoading(false);
    }, []);

    useEffect(() => {
        load();
        const t = setInterval(load, 15000);
        return () => clearInterval(t);
    }, [load]);

    const entries = useMemo(() => {
        const all: Entry[] = [
            ...incidents.map(incident => ({ kind: "incident" as const, at: toMs(incident.startedAt), incident })),
            ...actions.map(action => ({ kind: "action" as const, at: toMs(action.timestamp), action })),
            ...reports.map(report => ({ kind: "agent" as const, at: toMs(report.created_at), report })),
        ];
        return all.filter(e => show === "all" || e.kind === show).sort((a, b) => b.at - a.at);
    }, [incidents, actions, reports, show]);

    return (
        <div className="scrollbar flex-1 overflow-y-auto bg-background">
            <div className="border-b border-border bg-white px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="page-heading">Incident Timeline</h2>
                        <p className="mt-1 text-sm text-slate-500">Incidents, remediation actions and AI agent (Night Guardian) findings in the order they happened, newest first.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <div role="group" aria-label="Filter timeline" className="flex rounded-lg border border-border bg-white p-0.5 text-xs">
                            {([["all", "All"], ["incident", "Incidents"], ["action", "Actions"], ["agent", "AI agent"]] as const).map(([k, label]) => (
                                <button key={k} type="button" onClick={() => setShow(k)} aria-pressed={show === k}
                                    className={`rounded-md px-3 py-1.5 font-medium transition-colors ${show === k ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <button type="button" onClick={() => load()} aria-label="Refresh timeline"
                            className="rounded-lg border border-border bg-white p-2 text-slate-500 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring">
                            <RefreshCw className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
                {failed.length > 0 && (
                    <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        Not reachable: {failed.join(", ")}. The timeline shows only what could be loaded.
                    </p>
                )}

                {loading ? (
                    <p className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading timeline…</p>
                ) : entries.length === 0 ? (
                    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 text-center">
                        <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                        <h3 className="mt-3 text-base font-semibold text-slate-900">Nothing has happened yet</h3>
                        <p className="mt-1 max-w-sm text-sm text-slate-500">When Tagent detects an incident, runs a remediation or the AI agent reviews something, it will appear here.</p>
                    </div>
                ) : (
                    <ol className="relative ml-3 space-y-4 border-l border-slate-200 pl-6">
                        {entries.map((e, i) => (
                            <li key={i} className="relative">
                                <span className={`absolute -left-[31px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-background ${e.kind === "incident" ? SEVERITY_DOT[e.incident.severity] ?? "bg-slate-400" : e.kind === "agent" ? "bg-violet-500" : "bg-indigo-500"}`} />
                                {e.kind === "incident" ? (
                                    <Link href={`/incidents/${e.incident.id}`} className="block rounded-xl border border-border bg-white p-4 shadow-card transition-colors hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-ring">
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                                            <span className="font-semibold uppercase tracking-wide text-slate-700">Incident</span>
                                            <span className="capitalize">{e.incident.severity} · {e.incident.status}</span>
                                            <time className="ml-auto font-mono">{e.at ? when(e.at) : "time unknown"}</time>
                                        </div>
                                        <p className="mt-2 text-sm font-semibold text-slate-900">{e.incident.title}</p>
                                        <p className="mt-0.5 font-mono text-xs text-slate-500">{e.incident.namespace}/{e.incident.service}</p>
                                        {e.incident.rootCause && <p className="mt-2 text-xs text-slate-600">Root cause: {e.incident.rootCause}</p>}
                                    </Link>
                                ) : e.kind === "agent" ? (
                                    <div className="rounded-xl border border-border bg-white p-4 shadow-card">
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                            <Bot className="h-3.5 w-3.5 text-violet-600" aria-hidden />
                                            <span className="font-semibold uppercase tracking-wide text-slate-700">AI agent</span>
                                            <span>{e.report.detected_status}{e.report.dry_run ? " · dry run" : ""} · {Math.round((e.report.confidence ?? 0) * 100)}% confidence</span>
                                            <time className="ml-auto font-mono">{e.at ? when(e.at) : "time unknown"}</time>
                                        </div>
                                        <p className="mt-2 text-sm font-semibold text-slate-900">{e.report.title}</p>
                                        <p className="mt-0.5 font-mono text-xs text-slate-500">{e.report.namespace}/{e.report.target} · action {e.report.action}</p>
                                        {e.report.recommendation && <p className="mt-2 text-xs text-slate-600">{e.report.recommendation}</p>}
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-border bg-white p-4 shadow-card">
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                            <Wrench className="h-3.5 w-3.5 text-indigo-600" aria-hidden />
                                            <span className="font-semibold uppercase tracking-wide text-slate-700">Remediation</span>
                                            <span className="capitalize">{e.action.status}{e.action.dry_run ? " · dry run" : ""}</span>
                                            <time className="ml-auto font-mono">{e.at ? when(e.at) : "time unknown"}</time>
                                        </div>
                                        <p className="mt-2 text-sm font-semibold text-slate-900">{e.action.action} <span className="font-mono text-xs font-normal text-slate-500">{e.action.target}</span></p>
                                        {e.action.message && <p className="mt-1 text-xs text-slate-600">{e.action.message}</p>}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ol>
                )}
            </div>
        </div>
    );
}
