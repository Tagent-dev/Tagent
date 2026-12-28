"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
    AlertTriangle, ArrowRight, Bot, CheckCircle2, CircleDashed, FileText, GitCompare, Loader2,
    Network, Play, Search, ShieldCheck, Wrench, XCircle,
} from "lucide-react";
import {
    ApiError, getIncidents, runCorrelationAnalysis, runRootCauseAnalysis,
    type CorrelationResponse, type Incident, type RcaResponse,
} from "@/lib/api";
import { cn } from "@/lib/utils";

// ─── Investigations ──────────────────────────────────────────────────────────
// doc/Tagent.md §9–11: several agents investigate the same incident from
// different angles, each writes a report, and a top-level agent compares them
// and picks the most likely root cause and safest fix.
//
// Today the AI engine has two real investigators (RCA and correlation). They run
// in parallel here. The other two slots are shown as "not built yet" instead of
// faking output, and the decision is computed only from real reports.

type AgentState = "idle" | "running" | "done" | "failed" | "unavailable";

interface AgentSlot {
    id: string;
    name: string;
    focus: string;
    icon: typeof Bot;
}

const AGENTS: AgentSlot[] = [
    { id: "rca", name: "Agent 1 · Root cause", focus: "Pods, events, config and resource limits", icon: Search },
    { id: "correlation", name: "Agent 2 · Correlation", focus: "Related signals and blast radius", icon: Network },
    { id: "logs", name: "Agent 3 · Logs", focus: "Error patterns in pod logs", icon: FileText },
    { id: "changes", name: "Agent 4 · Changes", focus: "Recent deployments and dependencies", icon: GitCompare },
];
const BUILT = new Set(["rca", "correlation"]);

const LIFECYCLE = ["Detect", "Investigate", "Decide", "Remediate", "Learn"];

const SEV_STYLE: Record<string, string> = {
    critical: "border-red-200 bg-red-50 text-red-700",
    high: "border-amber-200 bg-amber-50 text-amber-700",
    medium: "border-indigo-200 bg-indigo-50 text-indigo-700",
    low: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

interface Run {
    state: Record<string, AgentState>;
    rca?: RcaResponse;
    correlation?: CorrelationResponse;
    errors: Record<string, string>;
}

const emptyRun = (): Run => ({
    state: Object.fromEntries(AGENTS.map(a => [a.id, BUILT.has(a.id) ? "idle" : "unavailable"])) as Record<string, AgentState>,
    errors: {},
});

export default function InvestigationsPage() {
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState("");
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [runs, setRuns] = useState<Record<string, Run>>({});

    useEffect(() => {
        let alive = true;
        getIncidents()
            .then(r => { if (alive) { setIncidents(r.incidents || []); setListError(""); } })
            .catch(e => { if (alive) setListError(e instanceof ApiError ? e.message : "Could not load incidents."); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, []);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return incidents
            .filter(i => statusFilter === "all" || i.status !== "resolved")
            .filter(i => !q || [i.title, i.service, i.namespace, i.id].some(v => (v || "").toLowerCase().includes(q)));
    }, [incidents, query, statusFilter]);

    useEffect(() => {
        if (!selectedId && visible.length > 0) setSelectedId(visible[0].id);
    }, [visible, selectedId]);

    const selected = incidents.find(i => i.id === selectedId) || null;
    const run = (selected && runs[selected.id]) || emptyRun();

    const investigate = useCallback(async (inc: Incident) => {
        const payload = { incident_id: inc.id, title: inc.title, service: inc.service, namespace: inc.namespace };
        const patch = (fn: (r: Run) => Run) => setRuns(prev => ({ ...prev, [inc.id]: fn(prev[inc.id] || emptyRun()) }));
        patch(r => ({ ...r, state: { ...r.state, rca: "running", correlation: "running" }, errors: {} }));

        // Agents run independently and in parallel (doc §9).
        await Promise.all([
            runRootCauseAnalysis(payload)
                .then(res => patch(r => ({ ...r, rca: res, state: { ...r.state, rca: "done" } })))
                .catch(e => patch(r => ({ ...r, state: { ...r.state, rca: "failed" }, errors: { ...r.errors, rca: errText(e) } }))),
            runCorrelationAnalysis(payload)
                .then(res => patch(r => ({ ...r, correlation: res, state: { ...r.state, correlation: "done" } })))
                .catch(e => patch(r => ({ ...r, state: { ...r.state, correlation: "failed" }, errors: { ...r.errors, correlation: errText(e) } }))),
        ]);
    }, []);

    const running = Object.values(run.state).includes("running");
    const reports = Object.values(run.state).filter(s => s === "done").length;
    const stage = !selected ? 0 : reports === 0 ? (running ? 1 : 0) : 2;

    return (
        <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
            {/* ── Incident list (facet column) ── */}
            <aside className="flex w-[300px] shrink-0 flex-col border-r border-border bg-white max-lg:w-[240px] max-md:hidden">
                <div className="space-y-2 border-b border-border p-3">
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="Search incidents"
                            aria-label="Search incidents"
                            className="h-8 w-full rounded-md border border-border bg-slate-50 pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        />
                    </div>
                    <div role="tablist" className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-0.5 text-xs font-medium">
                        {(["open", "all"] as const).map(f => (
                            <button key={f} role="tab" aria-selected={statusFilter === f} onClick={() => setStatusFilter(f)}
                                className={cn("rounded px-2 py-1 transition-colors", statusFilter === f ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                                {f === "open" ? "Open" : "All"}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex items-center justify-between px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-400">
                    <span>Incidents</span>
                    <span className="font-mono">{visible.length}</span>
                </div>
                <ul className="scrollbar flex-1 overflow-y-auto px-2 pb-3">
                    {loading && Array.from({ length: 4 }).map((_, i) => <li key={i} className="mb-1.5 h-14 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />)}
                    {!loading && listError && <li className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">{listError}</li>}
                    {!loading && !listError && visible.length === 0 && (
                        <li className="rounded-lg border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-6 text-center text-xs font-medium text-emerald-700">
                            {statusFilter === "open" ? "No open incidents." : "No incidents yet."}
                        </li>
                    )}
                    {visible.map(inc => {
                        const active = inc.id === selectedId;
                        const r = runs[inc.id];
                        const done = r ? Object.values(r.state).filter(s => s === "done").length : 0;
                        return (
                            <li key={inc.id}>
                                <button onClick={() => setSelectedId(inc.id)} aria-current={active ? "true" : undefined}
                                    className={cn("mb-1 w-full rounded-lg border px-3 py-2 text-left transition-colors", active ? "border-indigo-200 bg-indigo-50/70" : "border-transparent hover:bg-slate-50")}>
                                    <div className="flex items-center gap-2">
                                        <span className={cn("h-2 w-2 shrink-0 rounded-full", inc.severity === "critical" ? "bg-red-500" : inc.severity === "high" ? "bg-amber-500" : inc.severity === "medium" ? "bg-indigo-500" : "bg-emerald-500")} />
                                        <span className="flex-1 truncate text-xs font-medium text-slate-900">{inc.title}</span>
                                    </div>
                                    <div className="mt-0.5 flex items-center justify-between pl-4 text-xs text-slate-500">
                                        <span className="truncate font-mono">{inc.namespace}/{inc.service}</span>
                                        {done > 0 && <span className="shrink-0 text-indigo-600">{done} report{done !== 1 ? "s" : ""}</span>}
                                    </div>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </aside>

            {/* ── Investigation detail ── */}
            <section className="scrollbar min-w-0 flex-1 overflow-y-auto">
                {!selected ? (
                    <div className="flex h-full items-center justify-center p-6">
                        <div className="max-w-sm text-center">
                            <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-indigo-100 bg-indigo-50"><Search className="h-5 w-5 text-indigo-600" /></span>
                            <p className="text-sm font-semibold text-slate-900">{loading ? "Loading incidents…" : "No incident selected"}</p>
                            <p className="mt-1 text-xs text-slate-500">When the monitoring service detects an incident, pick it here to run an investigation.</p>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-5 p-5 sm:p-6">
                        {/* Header */}
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold uppercase", SEV_STYLE[selected.severity] || SEV_STYLE.medium)}>{selected.severity}</span>
                                    <span className="font-mono text-xs text-slate-400">{selected.id}</span>
                                    <span className="text-xs capitalize text-slate-500">· {selected.status}</span>
                                </div>
                                <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-slate-950">{selected.title}</h2>
                                <p className="mt-0.5 font-mono text-xs text-slate-500">{selected.namespace}/{selected.service}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Link href={`/incidents/${encodeURIComponent(selected.id)}`} className="rounded-lg border border-border bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50">
                                    Incident detail
                                </Link>
                                <button onClick={() => investigate(selected)} disabled={running}
                                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50">
                                    {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                                    {running ? "Investigating…" : reports > 0 ? "Re-run investigation" : "Run investigation"}
                                </button>
                            </div>
                        </div>

                        {/* Lifecycle strip */}
                        <ol className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-white p-2" aria-label="Incident lifecycle">
                            {LIFECYCLE.map((step, i) => {
                                const state = i < stage ? "done" : i === stage ? "current" : "todo";
                                return (
                                    <li key={step} className="flex flex-1 items-center gap-1">
                                        <span className={cn(
                                            "flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium",
                                            state === "done" ? "bg-emerald-50 text-emerald-700" : state === "current" ? "bg-indigo-600 text-white" : "text-slate-400",
                                        )}>
                                            {state === "done" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span className="font-mono text-xs">{i + 1}</span>}
                                            {step}
                                        </span>
                                        {i < LIFECYCLE.length - 1 && <ArrowRight className="h-3 w-3 shrink-0 text-slate-300" />}
                                    </li>
                                );
                            })}
                        </ol>

                        {/* Agent reports */}
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <h3 className="text-xs font-semibold text-slate-900">Agent reports</h3>
                                <span className="text-xs text-slate-500">{reports} of {BUILT.size} available agents reported</span>
                            </div>
                            <div className="grid gap-3 md:grid-cols-2">
                                {AGENTS.map(a => <AgentCard key={a.id} agent={a} state={run.state[a.id]} run={run} />)}
                            </div>
                        </div>

                        {/* Top-level decision */}
                        <Decision run={run} />
                    </div>
                )}
            </section>
        </div>
    );
}

function errText(e: unknown) {
    if (e instanceof ApiError) {
        if (e.status === 0 || e.status === 502) return "AI engine unreachable.";
        if (e.status === 503) return "Local model (Ollama) is not running.";
        return e.message;
    }
    return "Investigation failed.";
}

function StateBadge({ state }: { state: AgentState }) {
    const map: Record<AgentState, { label: string; cls: string; icon: React.ReactNode }> = {
        idle: { label: "Ready", cls: "bg-slate-100 text-slate-600", icon: <CircleDashed className="h-3 w-3" /> },
        running: { label: "Investigating", cls: "bg-indigo-50 text-indigo-700", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
        done: { label: "Report ready", cls: "bg-emerald-50 text-emerald-700", icon: <CheckCircle2 className="h-3 w-3" /> },
        failed: { label: "Failed", cls: "bg-red-50 text-red-700", icon: <XCircle className="h-3 w-3" /> },
        unavailable: { label: "Not built yet", cls: "bg-slate-100 text-slate-500", icon: <CircleDashed className="h-3 w-3" /> },
    };
    const s = map[state];
    return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.cls)}>{s.icon}{s.label}</span>;
}

function AgentCard({ agent, state, run }: { agent: AgentSlot; state: AgentState; run: Run }) {
    const muted = state === "unavailable";
    return (
        <article className={cn("flex flex-col rounded-xl border bg-white p-4", muted ? "border-dashed border-slate-300" : "border-border shadow-card")}>
            <header className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", muted ? "bg-slate-100" : "bg-indigo-50")}>
                        <agent.icon className={cn("h-4 w-4", muted ? "text-slate-400" : "text-indigo-600")} />
                    </span>
                    <div>
                        <p className={cn("text-xs font-semibold", muted ? "text-slate-500" : "text-slate-900")}>{agent.name}</p>
                        <p className="text-xs text-slate-500">{agent.focus}</p>
                    </div>
                </div>
                <StateBadge state={state} />
            </header>

            <div className="mt-3 flex-1 text-xs leading-relaxed text-slate-700">
                {state === "unavailable" && <p className="text-slate-500">This investigator is on the roadmap (doc §9). It will report here once the AI engine provides it.</p>}
                {state === "idle" && <p className="text-slate-500">Run the investigation to get this agent&apos;s report.</p>}
                {state === "running" && <div className="space-y-2"><div className="h-2.5 w-4/5 animate-pulse rounded bg-slate-100" /><div className="h-2.5 w-3/5 animate-pulse rounded bg-slate-100" /></div>}
                {state === "failed" && <p className="text-red-700">{run.errors[agent.id]}</p>}
                {state === "done" && agent.id === "rca" && run.rca && <RcaReport r={run.rca} />}
                {state === "done" && agent.id === "correlation" && run.correlation && <CorrelationReport r={run.correlation} />}
            </div>
        </article>
    );
}

function RcaReport({ r }: { r: RcaResponse }) {
    return (
        <div className="space-y-3">
            <p>{r.root_cause}</p>
            <Meter label="Confidence" value={Math.round((r.confidence || 0) * 100)} />
            {r.evidence?.length > 0 && <List title="Evidence" items={r.evidence} />}
            <p className="font-mono text-xs text-slate-400">model: {r.model}</p>
        </div>
    );
}

function CorrelationReport({ r }: { r: CorrelationResponse }) {
    const services = r.blast_radius?.affected_services || [];
    return (
        <div className="space-y-3">
            <p>{r.summary}</p>
            {r.correlated_events?.length > 0 && <List title="Correlated signals" items={r.correlated_events.map(e => `${e.type} · ${e.resource}: ${e.detail}`)} />}
            {services.length > 0 && (
                <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Blast radius</p>
                    <div className="flex flex-wrap gap-1">{services.map(s => <span key={s} className="rounded-md border border-border bg-slate-50 px-1.5 py-0.5 font-mono text-xs text-slate-700">{s}</span>)}</div>
                </div>
            )}
            <p className="font-mono text-xs text-slate-400">model: {r.model}</p>
        </div>
    );
}

function Meter({ label, value }: { label: string; value: number }) {
    return (
        <div>
            <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{label}</span><span className="font-mono font-semibold text-slate-900">{value}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600" style={{ width: `${value}%` }} /></div>
        </div>
    );
}

function List({ title, items }: { title: string; items: string[] }) {
    return (
        <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">{title}</p>
            <ul className="space-y-1">{items.slice(0, 5).map((it, i) => <li key={i} className="flex gap-1.5 text-xs"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />{it}</li>)}</ul>
        </div>
    );
}

// Top-level agent (doc §11). Built only from real reports: the RCA gives the
// cause, fix and confidence; correlation adds blast radius. With fewer than
// two reports it says so instead of claiming agreement.
function Decision({ run }: { run: Run }) {
    const { rca, correlation } = run;
    const reports = [rca, correlation].filter(Boolean).length;

    if (reports === 0) {
        return (
            <section className="rounded-xl border border-dashed border-slate-300 bg-white p-5">
                <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-slate-400" /><h3 className="text-xs font-semibold text-slate-700">Top-level decision</h3></div>
                <p className="mt-1.5 text-xs text-slate-500">Waiting for agent reports. The decision compares every report before choosing a cause and a fix.</p>
            </section>
        );
    }

    const blast = Array.from(new Set([...(rca?.blast_radius || []), ...(correlation?.blast_radius?.affected_services || [])]));
    const severity = rca?.severity || correlation?.severity || "";
    const agree = rca && correlation && severity && rca.severity && correlation.severity ? rca.severity === correlation.severity : null;

    return (
        <section className="overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3 text-white">
                <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /><h3 className="text-xs font-semibold">Top-level decision</h3></div>
                <span className="text-xs text-indigo-100">Based on {reports} report{reports !== 1 ? "s" : ""}{reports < 2 ? " · not a full comparison yet" : ""}</span>
            </div>
            <div className="grid gap-5 p-5 lg:grid-cols-[1.4fr_1fr]">
                <div className="space-y-4">
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Most likely root cause</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-800">{rca?.root_cause || correlation?.summary}</p>
                    </div>
                    {rca && rca.recommendations?.length > 0 && (
                        <div>
                            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Recommended fix</p>
                            <ol className="space-y-1.5">
                                {rca.recommendations.slice(0, 3).map((rec, i) => (
                                    <li key={i} className="flex gap-2 rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs text-slate-800">
                                        <span className="font-mono text-xs text-indigo-600">{i + 1}</span>{rec}
                                    </li>
                                ))}
                            </ol>
                        </div>
                    )}
                </div>
                <dl className="space-y-3 rounded-lg border border-border bg-slate-50/60 p-4 text-xs">
                    {rca && <div><dt className="text-xs text-slate-500">Confidence</dt><dd className="font-mono text-lg font-semibold text-slate-950">{Math.round(rca.confidence * 100)}%</dd></div>}
                    {severity && <div><dt className="text-xs text-slate-500">Severity</dt><dd><span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold uppercase", SEV_STYLE[severity] || SEV_STYLE.medium)}>{severity}</span></dd></div>}
                    {agree !== null && (
                        <div><dt className="text-xs text-slate-500">Agents agree on severity</dt>
                            <dd className={cn("flex items-center gap-1 font-medium", agree ? "text-emerald-700" : "text-amber-700")}>{agree ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}{agree ? "Yes" : "No, review before fixing"}</dd></div>
                    )}
                    {blast.length > 0 && <div><dt className="text-xs text-slate-500">Blast radius</dt><dd className="font-mono text-xs text-slate-800">{blast.join(", ")}</dd></div>}
                    <Link href="/remediation" className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700">
                        <Wrench className="h-3.5 w-3.5" />Go to remediation
                    </Link>
                </dl>
            </div>
        </section>
    );
}
