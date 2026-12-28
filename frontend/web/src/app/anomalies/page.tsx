"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, TrendingUp, WifiOff } from "lucide-react";
import {
    explainPrediction, getPredictivePredictions, triggerPredictiveCollection,
    type PredictiveExplainResponse, type PredictiveModelStats, type PredictiveResult,
} from "@/lib/api";

function tone(p: number): string {
    if (p >= 0.8) return "border-red-200 bg-red-50 text-red-700";
    if (p >= 0.5) return "border-amber-200 bg-amber-50 text-amber-700";
    return "border-blue-200 bg-blue-50 text-blue-700";
}

export default function AnomaliesPage() {
    const [items, setItems] = useState<PredictiveResult[]>([]);
    const [stats, setStats] = useState<PredictiveModelStats | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState<string | null>(null);
    const [explain, setExplain] = useState<Record<string, PredictiveExplainResponse | "loading" | "error">>({});

    const load = useCallback(async () => {
        try {
            const r = await getPredictivePredictions();
            setItems([...(r.predictions || [])].sort((a, b) => b.probability - a.probability));
            setStats(r.model_stats ?? null);
            setState("ready");
        } catch {
            setState(s => (s === "ready" ? s : "error"));
        }
    }, []);

    useEffect(() => {
        load();
        const t = setInterval(load, 30000);
        return () => clearInterval(t);
    }, [load]);

    const collect = async () => {
        setBusy(true);
        try { await triggerPredictiveCollection(); await load(); } catch { /* shown by state */ } finally { setBusy(false); }
    };

    const ask = async (p: PredictiveResult) => {
        const key = `${p.resource}|${p.predicted_issue}`;
        setOpen(key);
        if (explain[key] && explain[key] !== "error") return;
        setExplain(e => ({ ...e, [key]: "loading" }));
        try {
            const r = await explainPrediction(p.resource, p.predicted_issue, p.evidence);
            setExplain(e => ({ ...e, [key]: r }));
        } catch {
            setExplain(e => ({ ...e, [key]: "error" }));
        }
    };

    return (
        <div className="scrollbar flex-1 overflow-y-auto bg-background">
            <div className="border-b border-border bg-white px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="page-heading">Anomaly Detection</h2>
                        <p className="mt-1 text-sm text-slate-500">Failures the predictive model expects, based on trends in recent cluster data.</p>
                    </div>
                    <button type="button" onClick={collect} disabled={busy}
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Collect data now
                    </button>
                </div>
                {stats && (
                    <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[["Data points", stats.data_points], ["Tracked resources", stats.tracked_resources], ["Active predictions", stats.active_predictions], ["History window", stats.history_window]].map(([k, v]) => (
                            <div key={String(k)} className="rounded-lg border border-border bg-slate-50 px-3 py-2">
                                <dt className="text-xs text-slate-500">{k}</dt>
                                <dd className="font-mono text-sm font-semibold text-slate-900">{v}</dd>
                            </div>
                        ))}
                    </dl>
                )}
            </div>

            <div className="px-5 py-5 sm:px-6">
                {state === "loading" ? (
                    <p className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading predictions…</p>
                ) : state === "error" ? (
                    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 text-center">
                        <WifiOff className="h-8 w-8 text-amber-600" />
                        <h3 className="mt-3 text-base font-semibold text-slate-900">The AI engine is not reachable</h3>
                        <p className="mt-1 max-w-sm text-sm text-slate-500">Predictions come from the AI engine. This page will update when it is back.</p>
                    </div>
                ) : items.length === 0 ? (
                    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 text-center">
                        <TrendingUp className="h-8 w-8 text-emerald-600" />
                        <h3 className="mt-3 text-base font-semibold text-slate-900">No failures predicted</h3>
                        <p className="mt-1 max-w-md text-sm text-slate-500">
                            Nothing is trending toward failure. The model needs some history to work with, so a new install may stay quiet at first. Use “Collect data now” to add a snapshot.
                        </p>
                    </div>
                ) : (
                    <ul className="space-y-3">
                        {items.map(p => {
                            const key = `${p.resource}|${p.predicted_issue}`;
                            const ex = explain[key];
                            return (
                                <li key={key} className="rounded-xl border border-border bg-white p-4 shadow-card">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${tone(p.probability)}`}>{Math.round(p.probability * 100)}%</span>
                                        <h3 className="text-sm font-semibold text-slate-900">{p.predicted_issue}</h3>
                                        <span className="ml-auto text-xs text-slate-500">expected in {p.time_to_failure || "unknown"} · trend {p.trend_direction || "n/a"}</span>
                                    </div>
                                    <p className="mt-1 font-mono text-xs text-slate-500">{p.resource}</p>
                                    {p.evidence?.length > 0 && (
                                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-600">{p.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
                                    )}
                                    {p.preventive_action && <p className="mt-2 text-xs text-slate-700"><span className="font-medium">Suggested: </span>{p.preventive_action}</p>}
                                    <button type="button" onClick={() => ask(p)} aria-expanded={open === key}
                                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-ring">
                                        <Sparkles className="h-3.5 w-3.5" />Explain with AI
                                    </button>
                                    {open === key && (
                                        <div className="mt-3 rounded-lg border border-border bg-slate-50 p-3 text-xs text-slate-700" aria-live="polite">
                                            {ex === "loading" || !ex ? <span className="flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" />Asking the model…</span>
                                                : ex === "error" ? <span className="text-red-700">The model could not explain this. Check that it is running on the AI Models page.</span>
                                                    : (
                                                        <div className="space-y-2">
                                                            <p>{ex.explanation}</p>
                                                            {ex.root_cause_hypothesis && <p><span className="font-medium">Likely cause: </span>{ex.root_cause_hypothesis}</p>}
                                                            {ex.recommended_actions?.length > 0 && <ul className="list-disc pl-5">{ex.recommended_actions.map((a, i) => <li key={i}>{a}</li>)}</ul>}
                                                            <p className="text-xs text-slate-400">Model: {ex.model}</p>
                                                        </div>
                                                    )}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}
