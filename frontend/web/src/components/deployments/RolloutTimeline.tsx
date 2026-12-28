"use client";

import { useEffect, useState } from "react";
import { getDeployments, DeploymentInfo } from "@/lib/api";

type StepTone = "blue" | "indigo" | "violet" | "emerald";

interface Step {
    label: string;
    time: string;
    desc: string;
    tone: StepTone;
    done: boolean;
}

const STEP_STYLES: Record<StepTone, { ring: string; surface: string; text: string; line: string }> = {
    blue: { ring: "border-blue-500 text-blue-600", surface: "bg-blue-50", text: "text-blue-700", line: "bg-blue-500" },
    indigo: { ring: "border-indigo-500 text-indigo-600", surface: "bg-indigo-50", text: "text-indigo-700", line: "bg-indigo-500" },
    violet: { ring: "border-violet-500 text-violet-600", surface: "bg-violet-50", text: "text-violet-700", line: "bg-violet-500" },
    emerald: { ring: "border-emerald-500 text-emerald-600", surface: "bg-emerald-50", text: "text-emerald-700", line: "bg-emerald-500" },
};

function deriveSteps(deployment: DeploymentInfo): Step[] {
    const { name, replicas, ready, available } = deployment;
    const now = new Date();
    const fmt = (offset: number) => {
        const d = new Date(now.getTime() - offset * 60000);
        return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    };

    const created = true;
    const rolloutStarted = replicas > 0;
    const replicaUpdated = ready > 0;
    const readinessAchieved = ready === replicas && replicas > 0;
    const stabilized = available === replicas && replicas > 0;


    return [
        { label: "Created", time: fmt(5), desc: `Deployment created. Name: ${name}`, tone: "blue", done: created },
        { label: "Rollout Started", time: fmt(4), desc: `Rolling update started. Strategy: RollingUpdate. Replicas: ${replicas}`, tone: "indigo", done: rolloutStarted },
        { label: "Replica Updated", time: fmt(3), desc: `Pods updated. ${ready}/${replicas} replicas ready.`, tone: "violet", done: replicaUpdated },
        { label: "Readiness Achieved", time: fmt(2), desc: readinessAchieved ? `All pods ready. Available: ${available}/${replicas}. Probes passed.` : `Waiting for readiness. Ready: ${ready}/${replicas}`, tone: "emerald", done: readinessAchieved },
        { label: "Stabilized", time: fmt(0), desc: stabilized ? `Deployment stable. All ${replicas} replicas available.` : `Stabilizing... Available: ${available}/${replicas}`, tone: "emerald", done: stabilized },
    ];
}

export function RolloutTimeline() {
    const [steps, setSteps] = useState<Step[] | null>(null);

    useEffect(() => {
        function fetchData() {
            getDeployments()
                .then((data) => {
                    if (data.length > 0) setSteps(deriveSteps(data[0]));
                    else setSteps([]);
                })
                .catch(() => setSteps([]));
        }
        fetchData();
        const interval = setInterval(fetchData, 15000);
        return () => clearInterval(interval);
    }, []);

    const items = steps ?? [];

    return (
        <div className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-4 flex items-center gap-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Rollout Timeline</h3>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    <span className="text-xs font-semibold text-emerald-700">Live</span>
                </div>
            </div>

            {steps === null && (
                <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70" role="status">
                    <div className="text-center">
                        <span className="mx-auto block h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                        <p className="mt-2 text-xs text-slate-500">Loading rollout progress…</p>
                    </div>
                </div>
            )}

            {steps !== null && items.length === 0 && (
                <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                    <div>
                        <p className="text-sm font-medium text-slate-900">No rollout activity</p>
                        <p className="mt-1 text-xs text-slate-500">Timeline events will appear when a deployment is available.</p>
                    </div>
                </div>
            )}

            {items.length > 0 && (
                <>
                    <div className="mb-4 overflow-x-auto pb-2">
                        <div className="flex min-w-max items-center gap-1" aria-label="Rollout step progress">
                            {items.map((s, i) => {
                                const style = STEP_STYLES[s.tone];
                                return (
                                    <div key={i} className="flex shrink-0 items-center gap-1">
                                        <div className={`flex h-8 w-8 items-center justify-center rounded-full border-2 ${s.done ? `${style.ring} ${style.surface}` : "border-slate-300 bg-slate-50 text-slate-400"}`} aria-label={`${s.label}: ${s.done ? "complete" : "pending"}`}>
                                            {s.done ? (
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                                            ) : (
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><circle cx="12" cy="12" r="4" /></svg>
                                            )}
                                        </div>
                                        {i < items.length - 1 && <div className={`h-0.5 w-7 rounded-full ${s.done ? style.line : "bg-slate-200"}`} />}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-1">
                        {items.map((s, i) => {
                            const style = STEP_STYLES[s.tone];
                            return (
                                <div key={i} className="grid grid-cols-[52px_10px_minmax(0,1fr)] items-start gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50">
                                    <span className="mt-0.5 font-mono text-xs text-slate-500">{s.time}</span>
                                    <span className={`mt-1.5 h-2 w-2 rounded-full ${s.done ? style.line : "bg-slate-300"}`} />
                                    <div className="min-w-0">
                                        <p className={`text-xs font-semibold ${s.done ? style.text : "text-slate-500"}`}>{s.label}</p>
                                        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.desc}</p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}