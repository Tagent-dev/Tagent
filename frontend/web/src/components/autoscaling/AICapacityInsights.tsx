"use client";

import { useEffect, useState } from "react";
import { getAutoscaling, getPredictivePredictions } from "@/lib/api";

// Demo data removed: real values come from the API.
const ALL_INSIGHTS: Array<{ text: string; sub: string; confidence: number; impact: string; impactColor: string }> = [];

function deriveInsights(
    hpas: Array<{ name: string; current: number; desired: number; min: number; max: number; status: string }>,
    predictions: Array<{ resource: string; predicted_issue: string; probability: number; confidence: number }>
) {
    const insights: typeof ALL_INSIGHTS = [];

    for (const hpa of hpas) {
        if (hpa.current < hpa.desired) {
            insights.push({
                text: `${hpa.name} scaling up`,
                sub: `Current ${hpa.current} → Desired ${hpa.desired}`,
                confidence: 0, // rule-based, no model score
                impact: "High",
                impactColor: "#d97706",
            });
        } else if (hpa.current >= hpa.max * 0.9) {
            insights.push({
                text: `${hpa.name} near max capacity`,
                sub: `At ${hpa.current}/${hpa.max} replicas`,
                confidence: 0, // rule-based, no model score
                impact: "Medium",
                impactColor: "#d97706",
            });
        } else if (hpa.current === hpa.desired && hpa.status === "Healthy") {
            insights.push({
                text: `${hpa.name} scaling efficiently`,
                sub: "Traffic pattern matches capacity",
                confidence: 0, // rule-based, no model score
                impact: "Optimal",
                impactColor: "#059669",
            });
        } else if (hpa.current <= hpa.min) {
            insights.push({
                text: `${hpa.name} at minimum`,
                sub: "Consider scaling to zero if idle",
                confidence: 0, // rule-based, no model score
                impact: "Low",
                impactColor: "#22d3ee",
            });
        }
    }

    for (const pred of predictions.slice(0, 3)) {
        insights.push({
            text: `${pred.resource} predicted issue`,
            sub: pred.predicted_issue,
            confidence: Math.round(pred.confidence * 100) || Math.round(pred.probability * 100),
            impact: pred.probability > 0.7 ? "High" : "Medium",
            impactColor: pred.probability > 0.7 ? "#d97706" : "#7c3aed",
        });
    }

    return insights.length > 0 ? insights : [];
}

export function AICapacityInsights() {
    const [showAll, setShowAll] = useState(false);
    const [insights, setInsights] = useState<typeof ALL_INSIGHTS>([]);

    useEffect(() => {
        function load() {
            Promise.all([
                getAutoscaling().catch(() => null),
                getPredictivePredictions().catch(() => null),
            ]).then(([autoscaling, predictive]) => {
                const hpas = autoscaling?.hpas || [];
                const predictions = predictive?.predictions || [];
                if (hpas.length > 0 || predictions.length > 0) {
                    setInsights(deriveInsights(hpas, predictions));
                }
            });
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const visible = showAll ? insights : insights.slice(0, 5);
    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">AI Capacity Insights</h3>
                <button onClick={() => setShowAll(s => !s)} className="rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">{showAll ? "Show less" : "View all"}</button>
            </div>
            <div className="space-y-2">
                {visible.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                        <p className="text-sm font-medium text-slate-700">No capacity insights yet</p>
                        <p className="mt-1 text-xs text-slate-500">Insights will appear when autoscaling or prediction data is available.</p>
                    </div>
                )}
                {visible.map((ins, i) => (
                    <div key={i} className="flex flex-wrap items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 transition-colors hover:border-slate-300 hover:bg-slate-50">
                        <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ background: ins.impactColor, boxShadow: `0 0 4px ${ins.impactColor}` }} />
                        <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium leading-snug text-slate-900">{ins.text}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{ins.sub}</p>
                        </div>
                        <div className="ml-auto shrink-0 text-right">
                            <p className="font-mono text-xs text-slate-500">Confidence</p>
                            <p className="font-mono text-xs font-bold text-emerald-600">{ins.confidence > 0 ? `${ins.confidence}%` : "—"}</p>
                        </div>
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 mt-0.5" style={{ background: `${ins.impactColor}18`, color: ins.impactColor }}>
                            {ins.impact}
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}
