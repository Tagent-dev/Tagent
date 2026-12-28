"use client";

import { useEffect, useState } from "react";
import { getRecentEvents, type StreamEvent } from "@/lib/api";

type ActivityTone = "danger" | "warning" | "success";
type LoadStatus = "loading" | "ready" | "error";

interface Activity {
    action: string;
    desc: string;
    time: string;
    tone: ActivityTone;
}

const toneStyles: Record<ActivityTone, { dot: string; text: string }> = {
    danger: { dot: "bg-red-500", text: "text-red-700" },
    warning: { dot: "bg-amber-500", text: "text-amber-700" },
    success: { dot: "bg-emerald-500", text: "text-emerald-700" },
};

function formatRelativeTime(timestamp: string): string {
    const now = Date.now();
    const then = new Date(timestamp).getTime();
    const diffMs = now - then;
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
}

function severityToTone(severity: string): ActivityTone {
    const normalizedSeverity = severity.toLowerCase();
    if (normalizedSeverity === "critical" || normalizedSeverity === "error") return "danger";
    if (normalizedSeverity === "warning") return "warning";
    return "success";
}

function mapEventToActivity(event: StreamEvent): Activity {
    return {
        action: event.title,
        desc: event.detail,
        time: formatRelativeTime(event.timestamp),
        tone: severityToTone(event.severity),
    };
}

export function LiveActivityFeed() {
    const [activities, setActivities] = useState<Activity[]>([]);
    const [status, setStatus] = useState<LoadStatus>("loading");

    useEffect(() => {
        function fetchData() {
            getRecentEvents()
                .then((data) => {
                    setActivities(data.events.map(mapEventToActivity));
                    setStatus("ready");
                })
                .catch(() => {
                    setActivities([]);
                    setStatus("error");
                });
        }
        fetchData();
        const interval = setInterval(fetchData, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <section className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="live-activity-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <h3 id="live-activity-title" className="text-xs font-semibold text-slate-900">Live Activity Feed</h3>
                    <div className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" aria-hidden="true" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </div>
                </div>
                <button type="button" className="rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                    View all
                </button>
            </div>

            <div className="space-y-1" aria-live="polite">
                {status === "loading" && (
                    <div className="space-y-3 py-2" aria-label="Loading recent activity">
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="animate-pulse border-b border-border pb-3 motion-reduce:animate-none">
                                <div className="h-3 w-1/3 rounded bg-slate-200" />
                                <div className="mt-2 h-2.5 w-3/4 rounded bg-slate-100" />
                            </div>
                        ))}
                    </div>
                )}
                {status === "error" && (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center" role="status">
                        <p className="text-xs font-semibold text-slate-700">Waiting for activity data</p>
                        <p className="mt-1 text-xs text-slate-500">Tagent will retry automatically.</p>
                    </div>
                )}
                {status === "ready" && activities.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center">
                        <p className="text-xs font-medium text-slate-700">No recent activity</p>
                        <p className="mt-1 text-xs text-slate-500">New deployment events will appear here.</p>
                    </div>
                )}
                {status === "ready" && activities.map((activity, index) => {
                    const styles = toneStyles[activity.tone];
                    return (
                        <div key={index} className="flex items-start gap-2 border-b border-border py-2.5 last:border-0">
                            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <p className={`text-xs font-semibold ${styles.text}`}>{activity.action}</p>
                                <p className="truncate text-xs text-slate-500" title={activity.desc}>{activity.desc}</p>
                            </div>
                            <span className="shrink-0 font-mono text-xs text-slate-500">{activity.time}</span>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
