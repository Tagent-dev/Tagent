"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, X } from "lucide-react";
import { ApiError, getTrace, getTraceServices, getTraces, type TraceInfo } from "@/lib/api";
import { cn } from "@/lib/utils";

// Trace explorer (Datadog "Traces" layout, light theme): service facet on the
// left, a duration histogram on top, the trace list below, and a waterfall of
// spans for the selected trace. Backed by the monitoring service's Jaeger
// client. When Jaeger isn't configured the API says so and we show that.

const MIN_DURATIONS = [
    { label: "Any", value: "" },
    { label: "> 100 ms", value: "100ms" },
    { label: "> 500 ms", value: "500ms" },
    { label: "> 1 s", value: "1s" },
];

// Jaeger reports durations in microseconds.
const fmtDur = (us: number) => (us >= 1_000_000 ? `${(us / 1_000_000).toFixed(2)} s` : us >= 1000 ? `${(us / 1000).toFixed(1)} ms` : `${us} µs`);

export default function TracesPage() {
    const [services, setServices] = useState<string[]>([]);
    const [source, setSource] = useState<string>("");
    const [service, setService] = useState("");
    const [minDuration, setMinDuration] = useState("");
    const [traces, setTraces] = useState<TraceInfo[]>([]);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState<TraceInfo | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);

    useEffect(() => {
        getTraceServices().then(r => { setServices(r.services || []); setSource(r.source); }).catch(() => setServices([]));
    }, []);

    const load = useCallback(async () => {
        setState(s => (s === "ready" ? s : "loading"));
        try {
            const r = await getTraces(service || undefined, undefined, minDuration || undefined);
            setTraces(r.traces || []);
            setSource(r.source);
            setState("ready");
            setError("");
        } catch (e) {
            setState("error");
            setError(e instanceof ApiError && (e.status === 0 || e.status === 502) ? "The monitoring service is not reachable." : e instanceof Error ? e.message : "Could not load traces.");
        }
    }, [service, minDuration]);

    useEffect(() => { load(); }, [load]);

    const openTrace = async (t: TraceInfo) => {
        setSelected(t);
        if (t.spans?.length) return;
        setDetailLoading(true);
        try { setSelected(await getTrace(t.traceID)); } catch { /* keep summary */ } finally { setDetailLoading(false); }
    };

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return traces.filter(t => !q || t.traceID.toLowerCase().includes(q) || (t.services || []).some(s => s.toLowerCase().includes(q)) || (t.spans?.[0]?.operationName || "").toLowerCase().includes(q));
    }, [traces, query]);

    // Duration histogram: 12 buckets from 0 to the slowest trace.
    const hist = useMemo(() => {
        if (visible.length === 0) return [];
        const max = Math.max(...visible.map(t => t.duration));
        const n = 12, size = Math.max(1, Math.ceil(max / n));
        const buckets = Array.from({ length: n }, (_, i) => ({ from: i * size, count: 0 }));
        for (const t of visible) buckets[Math.min(n - 1, Math.floor(t.duration / size))].count++;
        return buckets;
    }, [visible]);
    const histMax = Math.max(1, ...hist.map(b => b.count));

    const notConfigured = source === "unavailable";

    return (
        <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
            {/* Facets */}
            <aside className="scrollbar w-[220px] shrink-0 overflow-y-auto border-r border-border bg-white p-3 max-md:hidden" aria-label="Filters">
                <fieldset className="mb-4">
                    <legend className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Service</legend>
                    <ul className="space-y-px">
                        {["", ...services].map(s => (
                            <li key={s || "all"}>
                                <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                                    <input type="radio" name="service" checked={service === s} onChange={() => setService(s)} className="h-3.5 w-3.5 accent-indigo-600" />
                                    <span className={cn("flex-1 truncate", s && "font-mono text-xs")}>{s || "All services"}</span>
                                </label>
                            </li>
                        ))}
                    </ul>
                    {services.length === 0 && <p className="px-1.5 text-xs text-slate-400">No traced services yet.</p>}
                </fieldset>
                <fieldset>
                    <legend className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Duration</legend>
                    {MIN_DURATIONS.map(d => (
                        <label key={d.label} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                            <input type="radio" name="dur" checked={minDuration === d.value} onChange={() => setMinDuration(d.value)} className="h-3.5 w-3.5 accent-indigo-600" />
                            {d.label}
                        </label>
                    ))}
                </fieldset>
            </aside>

            <section className="flex min-w-0 flex-1 flex-col">
                <div className="flex flex-wrap items-center gap-2 border-b border-border bg-white px-4 py-2.5">
                    <div className="relative min-w-[200px] flex-1">
                        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by trace ID, service or operation" aria-label="Search traces"
                            className="h-8 w-full rounded-md border border-border bg-slate-50 pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100" />
                    </div>
                    <span className="font-mono text-xs text-slate-500">{visible.length} traces</span>
                    <button onClick={load} aria-label="Refresh" className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"><RefreshCw className="h-3.5 w-3.5" /></button>
                </div>

                <div className="scrollbar min-h-0 flex-1 overflow-auto">
                    {state === "loading" ? (
                        <div className="space-y-1.5 p-4">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100 motion-reduce:animate-none" />)}</div>
                    ) : state === "error" ? (
                        <Empty title="Traces unavailable" body={error} />
                    ) : notConfigured ? (
                        <Empty title="Tracing is not connected" body="Set JAEGER_QUERY_URL on the monitoring service to see distributed traces here." />
                    ) : visible.length === 0 ? (
                        <Empty title="No traces found" body="No traces match this service and duration in the current window." />
                    ) : (
                        <>
                            {/* Histogram */}
                            <div className="border-b border-border bg-white px-4 py-3">
                                <p className="mb-2 text-xs font-medium text-slate-500">Trace duration distribution</p>
                                <div className="flex h-16 items-end gap-1" role="img" aria-label="Trace duration histogram">
                                    {hist.map((bk, i) => (
                                        <div key={i} className="flex flex-1 flex-col items-center" title={`${bk.count} traces ≥ ${fmtDur(bk.from)}`}>
                                            <div className="w-full rounded-t bg-indigo-500/80" style={{ height: `${(bk.count / histMax) * 100}%`, minHeight: bk.count ? 2 : 0 }} />
                                        </div>
                                    ))}
                                </div>
                                <div className="mt-1 flex justify-between font-mono text-xs text-slate-400"><span>0</span><span>{fmtDur((hist.at(-1)?.from ?? 0) * 13 / 12)}</span></div>
                            </div>

                            <table className="w-full border-collapse text-left text-xs">
                                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    <tr className="border-b border-border">
                                        <th scope="col" className="px-4 py-2">Start</th>
                                        <th scope="col" className="px-4 py-2">Root operation</th>
                                        <th scope="col" className="px-4 py-2">Services</th>
                                        <th scope="col" className="px-4 py-2 text-right">Spans</th>
                                        <th scope="col" className="px-4 py-2 text-right">Duration</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map(t => (
                                        <tr key={t.traceID} onClick={() => openTrace(t)} className={cn("cursor-pointer border-b border-border/70 hover:bg-indigo-50/30", selected?.traceID === t.traceID ? "bg-indigo-50/60" : "bg-white")}>
                                            <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-600">{t.startTime ? new Date(t.startTime / 1000).toLocaleTimeString() : "—"}</td>
                                            <td className="max-w-[280px] truncate px-4 py-2 font-medium text-slate-900">{t.spans?.[0]?.operationName || t.traceID.slice(0, 16)}</td>
                                            <td className="px-4 py-2 font-mono text-xs text-slate-600">{(t.services || []).join(", ")}</td>
                                            <td className="px-4 py-2 text-right font-mono text-xs tabular-nums text-slate-600">{t.spanCount}</td>
                                            <td className="px-4 py-2 text-right font-mono text-xs tabular-nums text-slate-900">{fmtDur(t.duration)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </>
                    )}
                </div>
            </section>

            {selected && (
                <aside className="scrollbar flex w-[420px] shrink-0 flex-col overflow-y-auto border-l border-border bg-white max-lg:hidden" aria-label="Trace detail">
                    <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900">Trace</p>
                            <p className="truncate font-mono text-xs text-slate-500">{selected.traceID}</p>
                        </div>
                        <button onClick={() => setSelected(null)} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
                    </div>
                    <div className="p-4">
                        <p className="mb-2 text-xs font-medium text-slate-500">Span waterfall · {fmtDur(selected.duration)}</p>
                        {detailLoading && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading spans…</p>}
                        <ul className="space-y-1.5">
                            {(selected.spans || []).map(sp => {
                                const left = selected.duration ? ((sp.startTime - selected.startTime) / selected.duration) * 100 : 0;
                                const width = selected.duration ? Math.max(0.8, (sp.duration / selected.duration) * 100) : 100;
                                return (
                                    <li key={sp.spanID}>
                                        <div className="flex justify-between gap-2 text-xs">
                                            <span className="truncate text-slate-800"><span className="font-mono text-slate-500">{sp.serviceName}</span> · {sp.operationName}</span>
                                            <span className="shrink-0 font-mono text-slate-500">{fmtDur(sp.duration)}</span>
                                        </div>
                                        <div className="mt-0.5 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-500" style={{ marginLeft: `${Math.max(0, Math.min(99, left))}%`, width: `${Math.min(100, width)}%` }} /></div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </aside>
            )}
        </div>
    );
}

function Empty({ title, body }: { title: string; body: string }) {
    return (
        <div className="flex h-full min-h-[260px] items-center justify-center p-6">
            <div className="max-w-sm text-center">
                <p className="text-xs font-semibold text-slate-900">{title}</p>
                <p className="mt-1 text-xs text-slate-500">{body}</p>
            </div>
        </div>
    );
}
