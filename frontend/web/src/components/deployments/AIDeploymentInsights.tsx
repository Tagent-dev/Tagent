"use client";

import { useEffect, useState } from "react";
import { getRiskScores, getPredictivePredictions, type ServiceRisk, type PredictiveResult } from "@/lib/api";

type InsightTone = "success" | "warning" | "danger";
type LoadStatus = "loading" | "ready" | "error";

interface Insight {
    text: string;
    sub: string;
    confidence: number;
    tone: InsightTone;
}

interface RiskDetail {
    deployment: string;
    issue: string;
    cause: string;
    action: string;
    confidence: number;
    severity: string;
}

const toneStyles: Record<InsightTone, { dot: string; text: string; surface: string }> = {
    success: { dot: "bg-emerald-500", text: "text-emerald-700", surface: "bg-emerald-50" },
    warning: { dot: "bg-amber-500", text: "text-amber-700", surface: "bg-amber-50" },
    danger: { dot: "bg-red-500", text: "text-red-700", surface: "bg-red-50" },
};

export function AIDeploymentInsights() {
    const [insights, setInsights] = useState<Insight[]>([]);
    const [topRisk, setTopRisk] = useState<RiskDetail | null>(null);
    const [status, setStatus] = useState<LoadStatus>("loading");

    useEffect(() => {
        async function load() {
            try {
                const [riskResult, predictionsResult] = await Promise.allSettled([
                    getRiskScores(),
                    getPredictivePredictions(),
                ]);

                if (riskResult.status === "rejected" && predictionsResult.status === "rejected") {
                    setInsights([]);
                    setTopRisk(null);
                    setStatus("error");
                    return;
                }

                const services: ServiceRisk[] = riskResult.status === "fulfilled"
                    ? riskResult.value.services || []
                    : [];
                const predictions: PredictiveResult[] = predictionsResult.status === "fulfilled"
                    ? predictionsResult.value.predictions || []
                    : [];

                const derived: Insight[] = [];
                const healthy = services.filter(service => service.risk_level === "low");
                const critical = services.filter(service => service.risk_level === "critical" || service.risk_level === "high");

                // confidence 0 = no model score; the UI then shows nothing instead of a made-up %.
                if (healthy.length > 0 && critical.length === 0) {
                    derived.push({ text: "No high-risk deployments", sub: `${healthy.length} service${healthy.length !== 1 ? "s" : ""} scored low risk`, confidence: 0, tone: "success" });
                }
                for (const service of critical.slice(0, 2)) {
                    derived.push({
                        text: `${service.service} at risk (score ${Math.round(service.risk_score)})`,
                        sub: service.prediction || service.recommended_action,
                        confidence: 0,
                        tone: service.risk_level === "critical" ? "danger" : "warning",
                    });
                }
                for (const prediction of predictions.slice(0, 2)) {
                    derived.push({
                        text: prediction.preventive_action,
                        sub: `${prediction.resource}: ${prediction.predicted_issue}`,
                        confidence: Math.round(prediction.confidence * 100),
                        tone: prediction.probability > 0.7 ? "danger" : prediction.probability > 0.4 ? "warning" : "success",
                    });
                }
                setInsights(derived.slice(0, 5));

                if (critical.length > 0) {
                    const top = critical[0];
                    setTopRisk({
                        deployment: top.service,
                        issue: top.prediction || "Elevated risk",
                        cause: top.factors?.[0]?.detail || "Unknown",
                        action: top.recommended_action,
                        // Real risk score from the AI engine (0–100), not an invented confidence.
                        confidence: Math.round(top.risk_score),
                        severity: top.risk_level,
                    });
                } else {
                    setTopRisk(null);
                }
                setStatus("ready");
            } catch {
                setInsights([]);
                setTopRisk(null);
                setStatus("error");
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const criticalRisk = topRisk?.severity === "critical";

    return (
        <section className="flex min-w-0 flex-col rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="deployment-insights-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <h3 id="deployment-insights-title" className="text-xs font-semibold text-slate-900">AI Deployment Insights</h3>
                    <div className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" aria-hidden="true" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </div>
                </div>
                <button type="button" className="rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                    View all
                </button>
            </div>

            <div className="flex-1 space-y-2" aria-live="polite">
                {status === "loading" && (
                    <div className="space-y-2" aria-label="Loading AI deployment insights">
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="animate-pulse rounded-lg border border-border bg-slate-50 p-3 motion-reduce:animate-none">
                                <div className="h-3 w-2/3 rounded bg-slate-200" />
                                <div className="mt-2 h-2.5 w-full rounded bg-slate-100" />
                            </div>
                        ))}
                    </div>
                )}
                {status === "error" && (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center" role="status">
                        <p className="text-xs font-semibold text-slate-700">AI insights not connected yet</p>
                        <p className="mt-1 text-xs text-slate-500">Tagent will retry automatically.</p>
                    </div>
                )}
                {status === "ready" && insights.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center">
                        <p className="text-xs font-medium text-slate-700">No deployment insights yet</p>
                        <p className="mt-1 text-xs text-slate-500">Insights will appear when enough deployment data is available.</p>
                    </div>
                )}
                {status === "ready" && insights.map((insight, index) => {
                    const styles = toneStyles[insight.tone];
                    return (
                        <div key={index} className="flex flex-wrap items-start gap-2 rounded-lg border border-border bg-slate-50 p-2.5 sm:flex-nowrap">
                            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <p className="text-xs leading-snug text-slate-900">{insight.text}</p>
                                <p className="mt-0.5 text-xs text-slate-500">{insight.sub}</p>
                            </div>
                            {insight.confidence > 0 && (
                                <span className="ml-3 shrink-0 font-mono text-xs text-slate-500 sm:ml-0">
                                    Confidence <span className={`font-semibold ${styles.text}`}>{insight.confidence}%</span>
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>

            {status === "ready" && topRisk && (
                <div className="mt-4 border-t border-border pt-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h4 className="text-xs font-semibold text-slate-900">Risk Analysis</h4>
                            <span className={`rounded-full border px-2 py-0.5 text-xs font-bold uppercase ${criticalRisk ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                                {topRisk.severity}
                            </span>
                        </div>
                        <button type="button" className="rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                            View full analysis
                        </button>
                    </div>
                    <div className="rounded-lg border border-border bg-slate-50 p-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs text-slate-500">Deployment</p>
                                <p className="break-words text-xs font-semibold text-slate-900">{topRisk.deployment}</p>
                                <p className="mt-2 text-xs text-slate-500">Issue</p>
                                <p className={`text-xs font-medium ${criticalRisk ? "text-red-700" : "text-amber-700"}`}>{topRisk.issue}</p>
                                <p className="mt-2 text-xs text-slate-500">Likely Cause</p>
                                <p className="text-xs text-slate-700">{topRisk.cause}</p>
                            </div>
                            <div className="shrink-0 text-right">
                                <p className="text-xs text-slate-500">Risk score</p>
                                <p className={`font-mono text-lg font-bold ${criticalRisk ? "text-red-700" : "text-amber-700"}`}>{topRisk.confidence}<span className="text-xs font-normal text-slate-500">/100</span></p>
                            </div>
                        </div>
                        <div className="mt-3 rounded-md border border-blue-100 bg-blue-50 p-2.5">
                            <p className="text-xs font-medium text-blue-700">Suggested Action</p>
                            <p className="mt-0.5 text-xs text-slate-700">{topRisk.action}</p>
                        </div>
                        <button type="button" className="mt-3 w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                            View Remediation Steps
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
