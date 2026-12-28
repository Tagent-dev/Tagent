"use client";

import { useEffect, useState } from "react";
import { getRecentEvents } from "@/lib/api";

// ─── Autoscaling Timeline (horizontal with large circle icons) ───────────────

// Demo data removed: real values come from the API.
const EVENTS: Array<{ time: string; line1: string; line2: string; color: string }> = [];

type TimelineEvent = typeof EVENTS[number];

const SEVERITY_COLORS: Record<string, string> = {
    critical: "#dc2626",
    high: "#d97706",
    warning: "#d97706",
    medium: "#7c3aed",
    low: "#2861d5",
    info: "#059669",
};

function mapEventsToTimeline(
    apiEvents: Array<{ type: string; title: string; detail: string; severity: string; timestamp: string }>
): TimelineEvent[] {
    return apiEvents.slice(0, 5).map((ev) => {
        const date = new Date(ev.timestamp);
        const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
        const words = ev.title.split(" ");
        const mid = Math.ceil(words.length / 2);
        const line1 = words.slice(0, mid).join(" ");
        const line2 = words.slice(mid).join(" ") || ev.type;
        const color = SEVERITY_COLORS[ev.severity] || "#059669";
        return { time, line1, line2, color };
    });
}

export function AutoscalingTimeline() {
    const [events, setEvents] = useState<TimelineEvent[]>([]);

    useEffect(() => {
        function load() {
            Promise.all([
                getRecentEvents().catch(() => null),
            ]).then(([eventsData]) => {
                const apiEvents = eventsData?.events || [];
                if (apiEvents.length > 0) {
                    const mapped = mapEventsToTimeline(apiEvents);
                    if (mapped.length > 0) setEvents(mapped);
                }
            });
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <section className="overflow-hidden rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            {/* Header */}
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">Autoscaling Timeline</h3>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="wi-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </div>
                </div>
                <button className="w-fit rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                    View all
                </button>
            </div>

            {/* Timeline */}
            {events.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center"><p className="text-sm font-medium text-slate-700">No scaling events yet</p><p className="mt-1 text-xs text-slate-500">Live events will appear here as workloads change.</p></div>
            ) : (
                <div className="overflow-x-auto pb-2 wi-scrollbar">
                    <div className="relative flex min-w-[620px] items-start justify-between px-4">
                        {/* Connecting line (behind circles) */}
                        <div
                            className="absolute top-[28px] left-[60px] right-[60px] h-[2px] rounded-full"
                            style={{
                                background: "linear-gradient(90deg, #10b981, #f59e0b, #2861d5, #3b82f6, #10b981)",
                                boxShadow: "0 0 6px rgba(88,166,255,0.3)",
                            }}
                        />

                        {/* Event nodes */}
                        {events.map((ev, i) => (
                            <div key={i} className="flex flex-col items-center relative z-10" style={{ width: "18%" }}>
                                {/* Circle with hexagonal icon */}
                                <div
                                    className="w-14 h-14 rounded-full flex items-center justify-center mb-3"
                                    style={{
                                        background: `${ev.color}12`,
                                        border: `2.5px solid ${ev.color}`,
                                        boxShadow: `0 0 12px ${ev.color}40, inset 0 0 8px ${ev.color}10`,
                                    }}
                                >
                                    {/* Hexagonal badge with cube icon */}
                                    <svg width="28" height="28" viewBox="0 0 32 32">
                                        <polygon
                                            points="16,2 28,9 28,23 16,30 4,23 4,9"
                                            fill={`${ev.color}20`}
                                            stroke={ev.color}
                                            strokeWidth="1.2"
                                            strokeOpacity="0.8"
                                        />
                                        <g transform="translate(16, 16)" style={{ filter: `drop-shadow(0 0 3px ${ev.color})` }}>
                                            <path d="M0,-6 L6,-3 L0,0 L-6,-3 Z" fill={ev.color} fillOpacity="0.6" stroke={ev.color} strokeWidth="0.5" strokeLinejoin="round" />
                                            <path d="M-6,-3 L0,0 L0,6 L-6,3 Z" fill={ev.color} fillOpacity="0.25" stroke={ev.color} strokeWidth="0.5" strokeLinejoin="round" />
                                            <path d="M6,-3 L0,0 L0,6 L6,3 Z" fill={ev.color} fillOpacity="0.4" stroke={ev.color} strokeWidth="0.5" strokeLinejoin="round" />
                                        </g>
                                    </svg>
                                </div>

                                {/* Time */}
                                <p className="mb-1 font-mono text-xs text-slate-500">{ev.time}</p>
                                {/* Label (2 lines) */}
                                <p className="text-center text-xs font-medium leading-tight text-slate-900">{ev.line1}</p>
                                <p className="text-center text-xs font-medium leading-tight text-slate-900">{ev.line2}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
