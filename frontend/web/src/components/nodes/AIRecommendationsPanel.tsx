"use client";

import { useEffect, useState } from "react";
import { getRiskSummary, getRiskPredictions, type RiskSummaryResponse } from "@/lib/api";

// Predictions carry no history, so the line is drawn at the real probability
// instead of an invented trend.
function sparkAtProbability(probability: number): string {
    const y = Math.round(Math.max(2, Math.min(18, 18 - probability * 16)));
    return `0,${y} 96,${y}`;
}

// ─── AI Recommendations Sidebar ──────────────────────────────────────────────

interface Rec {
    icon: "scale" | "drain" | "resize" | "update";
    iconColor: string;
    iconBg: string;
    title: string;
    badge: string;
    badgeColor: string;
    badgeBg: string;
    description: string;
    impactLabel: string;
    impactValue: string;
    impactColor: string;
    confidence: number;
    sparkPoints: string;
    sparkColor: string;
}


export function AIRecommendationsPanel() {
    const [recs, setRecs] = useState<Rec[]>([]);
    const [summary, setSummary] = useState<RiskSummaryResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        async function load() {
            try {
                const [riskData, predictions] = await Promise.all([
                    getRiskSummary().catch(() => null),
                    getRiskPredictions().catch(() => ({ predictions: [], total: 0 })),
                ]);
                const derived: Rec[] = [];
                const preds = predictions.predictions || [];

                for (const pred of preds.slice(0, 4)) {
                    const prob = pred.probability;
                    const color = prob > 0.7 ? "#dc2626" : prob > 0.4 ? "#d97706" : "#059669";
                    derived.push({
                        icon: prob > 0.7 ? "scale" : prob > 0.4 ? "drain" : "resize",
                        iconColor: color,
                        iconBg: `${color}26`,
                        title: pred.preventive_action.length > 25 ? pred.preventive_action.slice(0, 23) + "…" : pred.preventive_action,
                        badge: prob > 0.7 ? "Critical" : prob > 0.4 ? "Recommended" : "Proactive",
                        badgeColor: color,
                        badgeBg: `${color}26`,
                        description: `${pred.service}: ${pred.predicted_issue}`,
                        impactLabel: "Impact",
                        impactValue: pred.time_horizon,
                        impactColor: color,
                        confidence: Math.round(pred.probability * 100),
                        sparkColor: color,
                        sparkPoints: sparkAtProbability(prob),
                    });
                }
                setRecs(derived);
                setSummary(riskData);
                setError(false);
            } catch {
                setError(true);
            } finally {
                setLoading(false);
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);
    return (
        <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="#2861d5" aria-hidden="true"><path d="M12 0L14 9L24 12L14 15L12 24L10 15L0 12L10 9Z" /></svg>
                    <h3 className="text-sm font-semibold text-slate-900">AI Recommendations</h3>
                </div>
                <button className="rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
            </div>

            {/* Recommendations */}
            <div className="p-3 sm:p-4">
                {loading ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Loading AI recommendations">
                        {[0, 1].map(item => <div key={item} className="h-28 animate-pulse rounded-lg border border-slate-200 bg-slate-50" />)}
                    </div>
                ) : error ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-6 text-center text-sm text-red-700" role="alert">Recommendations are temporarily unavailable.</div>
                ) : recs.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
                        <p className="text-sm font-medium text-slate-900">No recommendations right now</p>
                        <p className="mt-1 text-xs text-slate-500">The cluster has no active predictive actions.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {recs.map((rec, i) => <RecCard key={i} rec={rec} />)}
                    </div>
                )}

                {/* Live risk gauges from the AI engine's risk summary (no history yet, so flat lines) */}
                {summary && (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[
                            { label: "Overall risk", value: Math.round(summary.overall_score), unit: "/100" },
                            { label: "At-risk services", value: summary.total_services_at_risk, unit: "" },
                            { label: "Critical / high", value: summary.critical_count + summary.high_count, unit: "" },
                            { label: "AI confidence", value: Math.round(summary.ai_confidence), unit: "%" },
                        ].map((g, i) => {
                            const level = i === 0 ? summary.overall_level : g.value > 0 && i < 3 ? (i === 2 ? "high" : "medium") : "low";
                            const color = level === "critical" || level === "high" ? "#dc2626" : level === "medium" ? "#d97706" : "#059669";
                            const status = i === 3 ? "Model" : level.charAt(0).toUpperCase() + level.slice(1);
                            return (
                                <GaugeCard key={g.label} label={g.label} value={g.value} unit={g.unit} status={status} statusColor={i === 3 ? "#2861d5" : color}
                                    sparkColor={i === 3 ? "#2861d5" : color} sparkPoints="0,10 96,10" hideMenu={i > 1} />
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── Single Recommendation Card ──────────────────────────────────────────────

function RecCard({ rec }: { rec: Rec }) {
    return (
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 transition-colors hover:border-indigo-200 hover:bg-white">
            <div className="flex items-start gap-2.5 mb-2">
                <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0" style={{ background: rec.iconBg }}>
                    <RecIcon icon={rec.icon} color={rec.iconColor} />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                        <p className="text-xs font-semibold text-slate-900">{rec.title}</p>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold shrink-0" style={{ background: rec.badgeBg, color: rec.badgeColor, border: `1px solid ${rec.badgeColor}40` }}>
                            {rec.badge}
                        </span>
                    </div>
                    <p className="text-xs leading-snug text-slate-500">{rec.description}</p>
                </div>
            </div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                    {rec.impactLabel} <span className="ml-0.5 font-semibold" style={{ color: rec.impactColor }}>{rec.impactValue}</span>
                </span>
                <span>
                    Confidence <span className="ml-0.5 font-semibold text-slate-900">{rec.confidence}%</span>
                </span>
            </div>
            <Sparkline points={rec.sparkPoints} color={rec.sparkColor} />
        </div>
    );
}

// ─── Mini Gauge Card ─────────────────────────────────────────────────────────

function GaugeCard({ label, value, unit, status, statusColor, subStatus, subStatusColor, sparkColor, sparkPoints, hideMenu }: {
    label: string; value: number; unit: string; status: string; statusColor: string;
    subStatus?: string; subStatusColor?: string;
    sparkColor: string; sparkPoints: string; hideMenu?: boolean;
}) {
    return (
        <div className="relative rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="mb-1 flex items-center justify-between gap-1">
                <p className="truncate text-xs font-medium text-slate-500">{label}</p>
                {!hideMenu && (
                    <button aria-label={`More options for ${label}`} className="rounded text-slate-400 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                        <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
                            <circle cx="3" cy="8" r="1.2" /><circle cx="8" cy="8" r="1.2" /><circle cx="13" cy="8" r="1.2" />
                        </svg>
                    </button>
                )}
            </div>
            <p className="text-lg font-bold leading-none text-slate-900">{value}<span className="text-xs font-medium text-slate-500">{unit}</span></p>
            <Sparkline points={sparkPoints} color={sparkColor} small />
            <div className="flex items-center justify-between mt-1.5">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold" style={{ background: `${statusColor}20`, color: statusColor }}>
                    {status}
                </span>
                {subStatus && (
                    <span className="text-xs font-semibold" style={{ color: subStatusColor }}>
                        {subStatus}
                    </span>
                )}
            </div>
        </div>
    );
}

// ─── Sparkline ───────────────────────────────────────────────────────────────

function Sparkline({ points, color, small }: { points: string; color: string; small?: boolean }) {
    const id = color.replace("#", "") + (small ? "-s" : "");
    return (
        <svg width="100%" height={small ? "16" : "24"} viewBox="0 0 96 20" preserveAspectRatio="none" className="block">
            <defs>
                <linearGradient id={`g-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor={color} stopOpacity="0.4" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
            </defs>
            <polygon points={`${points} 96,20 0,20`} fill={`url(#g-${id})`} />
            <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.5" style={{ filter: "blur(1.5px)" }} />
            <polyline points={points} fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

// ─── Recommendation Icons ────────────────────────────────────────────────────

function RecIcon({ icon, color }: { icon: Rec["icon"]; color: string }) {
    const props = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    if (icon === "scale") return (
        <svg {...props}>
            <polyline points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
    );
    if (icon === "drain") return (
        <svg {...props}>
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
            <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
        </svg>
    );
    if (icon === "resize") return (
        <svg {...props}>
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
    );
    // update / shield
    return (
        <svg {...props}>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <polyline points="9 12 11 14 15 10" />
        </svg>
    );
}
