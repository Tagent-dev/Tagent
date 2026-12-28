"use client";

import { useEffect, useState } from "react";
import { getFleetClusters, getIncidents, type ClusterRegistration, type Incident } from "@/lib/api";

// ─── AI Fleet Intelligence + Active Incident Timeline ────────────────────────

interface Insight {
    text: string;
    sub: string;
    confidence: number;
    color: string;
}

interface TimelineEvent {
    time: string;
    badge: string;
    desc: string;
    color: string;
}

const FALLBACK_INSIGHTS: Insight[] = [];

const FALLBACK_TIMELINE: TimelineEvent[] = [];

function deriveInsights(clusters: ClusterRegistration[]): Insight[] {
    if (clusters.length === 0) return [];
    const insights: Insight[] = [];
    const healthy = clusters.filter(c => c.status === "healthy" || c.health_score >= 80);
    const warning = clusters.filter(c => c.status === "warning" || (c.health_score >= 50 && c.health_score < 80));
    const critical = clusters.filter(c => c.status === "critical" || c.health_score < 50);

    // Rule-based summaries of real cluster health. No model score exists, so
    // confidence is 0 and renders as "—". Nothing is claimed that isn't measured.
    if (critical.length > 0) {
        insights.push({ text: `Critical issue in ${critical[0].name}`, sub: `Health score: ${critical[0].health_score}`, confidence: 0, color: "#dc2626" });
    }
    if (warning.length > 0) {
        insights.push({ text: `${warning[0].name} showing warnings`, sub: `${warning[0].active_incidents} active incidents`, confidence: 0, color: "#d97706" });
    }
    if (clusters.length > 0) {
        insights.push({ text: `${healthy.length} of ${clusters.length} cluster${clusters.length !== 1 ? "s" : ""} healthy`, sub: "Health score 80 or above", confidence: 0, color: "#059669" });
    }
    return insights.slice(0, 5);
}

function deriveTimeline(incidents: Incident[]): TimelineEvent[] {
    if (incidents.length === 0) return [];
    const active = incidents.filter(i => i.status === "active" || i.status === "investigating").slice(0, 4);
    if (active.length === 0) return [];
    return active.map(inc => {
        const time = inc.startedAt ? new Date(inc.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
        const color = inc.severity === "critical" ? "#dc2626" : inc.severity === "high" ? "#d97706" : "#4275dd";
        return { time, badge: inc.severity.charAt(0).toUpperCase() + inc.severity.slice(1), desc: inc.title, color };
    });
}

export function AIFleetIntelligence() {
    const [insights, setInsights] = useState<Insight[]>([]);
    const [timeline, setTimeline] = useState<TimelineEvent[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const [fleetData, incidentData] = await Promise.all([
                    getFleetClusters().catch(() => ({ clusters: [], total: 0 })),
                    getIncidents().catch(() => ({ incidents: [], total: 0 })),
                ]);
                setInsights(deriveInsights(fleetData.clusters));
                setTimeline(deriveTimeline(incidentData.incidents));
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);
    return (
        <>
            <section className="rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="ai-fleet-title">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 id="ai-fleet-title" className="text-sm font-semibold text-slate-900">AI Fleet Intelligence</h3>
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                            <span className="wi-live-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <span className="text-xs font-semibold text-emerald-700">Live</span>
                        </div>
                    </div>
                    <button className="rounded-md px-1.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
                </div>
                <div className="space-y-2">
                    {insights.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">No fleet insights are available yet.</div>
                    ) : insights.map((ins, i) => (
                        <div key={i} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 transition-colors hover:border-indigo-200 hover:bg-indigo-50/40">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ins.color }} />
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium leading-snug text-slate-900">{ins.text}</p>
                                <p className="mt-0.5 text-xs text-slate-500">{ins.sub}</p>
                            </div>
                            {ins.confidence > 0 && (
                                <span className="shrink-0 text-right font-mono text-xs text-slate-500 sm:text-xs">Confidence <span className="font-semibold" style={{ color: ins.color }}>{ins.confidence}%</span></span>
                            )}
                        </div>
                    ))}
                </div>
            </section>

            <section className="rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="incident-timeline-title">
                <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 id="incident-timeline-title" className="text-sm font-semibold text-slate-900">Active Incident Timeline</h3>
                    <button className="rounded-md px-1.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
                </div>
                <div className="space-y-2.5">
                    {timeline.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-6 text-center text-xs font-medium text-emerald-700">No active incidents.</div>
                    ) : timeline.map((ev, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                            <span className="w-10 shrink-0 font-mono text-xs text-slate-500">{ev.time}</span>
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ev.color }} />
                            <span className="rounded-md px-1.5 py-0.5 text-xs font-semibold" style={{ background: `${ev.color}12`, color: ev.color }}>{ev.badge}</span>
                            <span className="min-w-0 basis-full pl-[60px] text-xs text-slate-500 sm:basis-auto sm:truncate sm:pl-0">{ev.desc}</span>
                        </div>
                    ))}
                </div>
            </section>
        </>
    );
}
