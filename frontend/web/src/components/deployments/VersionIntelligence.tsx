"use client";

import { useEffect, useState } from "react";
import { getDeployments, DeploymentInfo } from "@/lib/api";

interface VersionData {
    currentVersion: string;
    currentAge: string;
    previousVersion: string;
    previousAge: string;
    rolloutHistory: number;
    failedRollouts: number;
}

function deriveVersionData(deployments: DeploymentInfo[]): VersionData {
    if (deployments.length === 0) {
        return {
            currentVersion: "—",
            currentAge: "—",
            previousVersion: "—",
            previousAge: "—",
            rolloutHistory: 0,
            failedRollouts: 0,
        };
    }

    const sorted = [...deployments].sort((a, b) => parseAge(a.age) - parseAge(b.age));
    const current = sorted[0];
    const previous = sorted.length > 1 ? sorted[1] : null;
    const failedRollouts = deployments.filter(d => d.ready === 0).length;

    return {
        currentVersion: `${current.name} (${current.ready}/${current.replicas})`,
        currentAge: `Deployed ${current.age} ago`,
        previousVersion: previous ? `${previous.name} (${previous.ready}/${previous.replicas})` : "—",
        previousAge: previous ? `Deployed ${previous.age} ago` : "—",
        rolloutHistory: deployments.length,
        failedRollouts,
    };
}

function parseAge(age: string): number {
    let totalMinutes = 0;
    const hourMatch = age.match(/([\d.]+)\s*h/);
    const minMatch = age.match(/([\d.]+)\s*m/);
    const dayMatch = age.match(/([\d.]+)\s*d/);
    if (dayMatch) totalMinutes += parseFloat(dayMatch[1]) * 1440;
    if (hourMatch) totalMinutes += parseFloat(hourMatch[1]) * 60;
    if (minMatch) totalMinutes += parseFloat(minMatch[1]);
    return totalMinutes;
}


export function VersionIntelligence() {
    const [versionData, setVersionData] = useState<VersionData | null>(null);

    useEffect(() => {
        function fetchData() {
            getDeployments()
                .then((data) => setVersionData(deriveVersionData(data)))
                .catch(() => setVersionData({
                    currentVersion: "—",
                    currentAge: "—",
                    previousVersion: "—",
                    previousAge: "—",
                    rolloutHistory: 0,
                    failedRollouts: 0,
                }));
        }
        fetchData();
        const interval = setInterval(fetchData, 15000);
        return () => clearInterval(interval);
    }, []);

    const data = versionData;
    const metricCard = "rounded-xl border border-border bg-slate-50/70 p-3 text-center";

    return (
        <div className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <h3 className="mb-4 text-sm font-semibold text-slate-900">Version Intelligence</h3>

            {data === null ? (
                <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70" role="status">
                    <div className="text-center">
                        <span className="mx-auto block h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                        <p className="mt-2 text-xs text-slate-500">Loading version data…</p>
                    </div>
                </div>
            ) : (
                <>
                    <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className={`${metricCard} border-indigo-200 bg-indigo-50/60`}>
                            <p className="text-xs font-medium text-slate-500">Current Version</p>
                            <p className="mt-1 break-words font-mono text-base font-bold leading-snug text-slate-900 sm:text-lg">{data.currentVersion}</p>
                            <p className="mt-1 text-xs text-slate-500">{data.currentAge}</p>
                        </div>
                        <div className={metricCard}>
                            <p className="text-xs font-medium text-slate-500">Previous Version</p>
                            <p className="mt-1 break-words font-mono text-base font-bold leading-snug text-slate-700 sm:text-lg">{data.previousVersion}</p>
                            <p className="mt-1 text-xs text-slate-500">{data.previousAge}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className={metricCard}>
                            <p className="text-xs font-medium text-slate-500">Rollout History</p>
                            <p className="mt-1 font-mono text-xl font-bold leading-none text-blue-700">{data.rolloutHistory}</p>
                            <p className="mt-1 text-xs text-slate-500">total deployments</p>
                        </div>
                        <div className={`${metricCard} ${data.failedRollouts > 0 ? "border-red-200 bg-red-50/60" : ""}`}>
                            <p className="text-xs font-medium text-slate-500">Failed Rollouts</p>
                            <p className={`mt-1 font-mono text-xl font-bold leading-none ${data.failedRollouts > 0 ? "text-red-700" : "text-emerald-700"}`}>{data.failedRollouts}</p>
                            <p className="mt-1 text-xs text-slate-500">ready = 0</p>
                        </div>
                    </div>

                    <div className="mt-4 border-t border-border pt-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700"><span aria-hidden="true">⚠</span> Rollback Available</span>
                            <button className="rounded-md px-2 py-1 text-left text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:text-right">Instant rollback ready</button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}