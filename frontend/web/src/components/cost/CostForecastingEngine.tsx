"use client";

import { useEffect, useState } from "react";
import { getCostSummary, getRiskSummary, type CostSummary, type RiskSummaryResponse } from "@/lib/api";

const CHART_DATA: Record<string, { actual: string; forecast: string; annotation: string }> = {
    "7 Days": { actual: "0,85 30,82 60,78 90,75 120,72 150,70 180,68", forecast: "180,68 210,66 240,64 270,63 300,62", annotation: "Forecast: $5,800\nConfidence: 97%" },
    "30 Days": { actual: "0,80 30,75 60,70 90,65 120,60 150,55 180,50", forecast: "180,50 210,47 240,44 270,42 300,40", annotation: "Forecast: $22,300\nConfidence: 96%" },
    "90 Days": { actual: "0,90 30,85 60,78 90,72 120,65 150,58 180,52", forecast: "180,52 210,48 240,44 270,40 300,36", annotation: "Forecast: $68,400\nConfidence: 91%" },
};

type LoadState = "loading" | "ready" | "error";

export function CostForecastingEngine() {
    const [period, setPeriod] = useState("30 Days");
    const [costData, setCostData] = useState<CostSummary | null>(null);
    const [riskData, setRiskData] = useState<RiskSummaryResponse | null>(null);
    const [loadState, setLoadState] = useState<LoadState>("loading");

    useEffect(() => {
        const load = () => {
            let successful = false;
            const markReady = () => {
                successful = true;
                setLoadState("ready");
            };
            const markError = () => {
                if (!successful) setLoadState("error");
            };
            getCostSummary().then(data => { setCostData(data); markReady(); }).catch(markError);
            getRiskSummary().then(data => { setRiskData(data); markReady(); }).catch(markError);
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    const data = CHART_DATA[period];
    const monthlySpend = costData?.monthly_spend ?? "—";
    const spendNum = costData ? parseFloat(costData.monthly_spend.replace(/[^0-9.]/g, "")) : 0;
    const savingsNum = costData ? parseFloat(costData.potential_savings.replace(/[^0-9.]/g, "")) : 0;
    const forecastNext = spendNum > 0 ? `$${Math.round(spendNum * 1.08).toLocaleString()}` : "—";
    const changePercent = spendNum > 0 ? `+${((savingsNum / spendNum) * 100).toFixed(1)}%` : "—";
    const budgetThreshold = spendNum > 0 ? `$${Math.round(spendNum * 1.15).toLocaleString()}` : "—";
    const aiConfidence = riskData ? `${riskData.ai_confidence}%` : "—";
    const aiConfidenceNum = riskData?.ai_confidence ?? 0;

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="cost-forecast-title">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h3 id="cost-forecast-title" className="text-sm font-semibold text-slate-900">Cost Forecasting Engine</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Projected spend and budget trajectory</p>
                </div>
                <div className="flex w-full items-center rounded-lg border border-slate-200 bg-slate-50 p-1 sm:w-auto" aria-label="Forecast period">
                    {["7 Days", "30 Days", "90 Days"].map(t => (
                        <button
                            key={t}
                            onClick={() => setPeriod(t)}
                            aria-pressed={period === t}
                            className={`h-7 flex-1 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 sm:flex-none ${period === t ? "border border-slate-200 bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}
                        >
                            {t}
                        </button>
                    ))}
                </div>
            </div>

            {loadState === "error" && !costData && !riskData && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5" role="alert">
                    <p className="text-xs font-semibold text-red-700">Live forecast metrics are unavailable</p>
                    <p className="mt-0.5 text-xs text-red-600">The projection remains visible while the next refresh retries.</p>
                </div>
            )}
            {loadState === "loading" && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700" role="status">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
                    Loading live forecast metrics…
                </div>
            )}

            <div className="relative mb-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/60 px-2 pb-1 pt-8 sm:px-3">
                <div className="absolute right-3 top-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full bg-blue-600" />Actual Spend</span>
                    <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full bg-indigo-500" />Forecast</span>
                </div>
                <svg width="100%" height="136" viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label={`${period} actual spend and forecast chart`}>
                    <defs>
                        <linearGradient id="fc-fill" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="fc-forecast" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#4275dd" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="#4275dd" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    {[20, 45, 70, 95].map(y => <line key={y} x1="0" y1={y} x2="300" y2={y} stroke="#e2e8f0" strokeWidth="0.7" />)}
                    <line x1="0" y1="100" x2="300" y2="100" stroke="#64748b" strokeWidth="0.7" />
                    <polygon points={`${data.actual} 180,100 0,100`} fill="url(#fc-fill)" />
                    <polyline points={data.actual} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <polygon points={`${data.forecast} 300,100 180,100`} fill="url(#fc-forecast)" />
                    <polyline points={data.forecast} fill="none" stroke="#4275dd" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="0" y1="35" x2="300" y2="35" stroke="#dc2626" strokeWidth="0.8" strokeDasharray="3 3" strokeOpacity="0.65" />
                    <rect x="222" y="21" width="74" height="21" rx="3" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.7" />
                    <text x="226" y="29" fontSize="6.5" fill="#2861d5" fontFamily="var(--font-mono)">{data.annotation.split("\n")[0]}</text>
                    <text x="226" y="37" fontSize="6" fill="#64748b" fontFamily="var(--font-mono)">{data.annotation.split("\n")[1]}</text>
                    <text x="0" y="108" fontSize="6" fill="#64748b">Earlier</text>
                    <text x="300" y="108" textAnchor="end" fontSize="6" fill="#64748b">Projected</text>
                </svg>
            </div>

            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {[
                    { label: "Current Trajectory", value: monthlySpend, change: changePercent, color: "#d97706" },
                    { label: "Forecast Next Month", value: forecastNext, change: "+8.6%", color: "#d97706" },
                    { label: "Budget Threshold", value: budgetThreshold, badge: "Within budget", badgeColor: "#059669" },
                    { label: "AI Confidence", value: aiConfidence, ring: true },
                ].map((s, i) => (
                    <div key={i} className="min-h-[92px] rounded-lg border border-slate-200 bg-white p-3 text-center">
                        <p className="text-xs font-medium text-slate-500">{s.label}</p>
                        <p className="mt-1.5 font-mono text-base font-semibold leading-none text-slate-900">{s.value}</p>
                        {s.change && <p className="mt-1.5 text-xs font-semibold" style={{ color: s.color }}>{s.change}</p>}
                        {s.badge && <p className="mt-1.5 text-xs font-semibold" style={{ color: s.badgeColor }}>{s.badge}</p>}
                        {s.ring && (
                            <svg width="30" height="30" viewBox="0 0 30 30" className="mx-auto mt-1.5" role="img" aria-label={`AI confidence ${aiConfidence}`}>
                                <circle cx="15" cy="15" r="11.5" fill="none" stroke="#e2e8f0" strokeWidth="3" />
                                <circle cx="15" cy="15" r="11.5" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 11.5 * (aiConfidenceNum / 100)} ${2 * Math.PI * 11.5 * (1 - aiConfidenceNum / 100)}`} transform="rotate(-90 15 15)" />
                            </svg>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}
