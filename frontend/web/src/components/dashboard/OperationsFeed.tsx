"use client";

import { useEffect, useState } from "react";
import { getRecentEvents, getRemediationHistory, getIncidents, getDeployments, type StreamEvent, type RemediationResult, type Incident, type DeploymentInfo } from "@/lib/api";
import { AlertTriangle, Wrench, GitBranch, Brain } from "lucide-react";
import Link from "next/link";

type FeedSeverity = "critical" | "warning" | "info" | "success";

interface FeedItemData {
    time: string;
    message: string;
    service?: string;
    severity: FeedSeverity;
}

const dotColors: Record<FeedSeverity, string> = {
    critical: "bg-red-400",
    warning: "bg-amber-400",
    info: "bg-blue-400",
    success: "bg-emerald-400",
};

const badgeColors: Record<FeedSeverity, string> = {
    critical: "border-red-200 bg-red-50 text-red-700",
    warning: "border-amber-200 bg-amber-50 text-amber-700",
    info: "border-blue-200 bg-blue-50 text-blue-700",
    success: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const badgeLabels: Record<FeedSeverity, string> = {
    critical: "Critical",
    warning: "Warning",
    info: "Info",
    success: "Success",
};

function FeedItem({ time, message, service, severity }: FeedItemData) {
    return (
        <div className="flex items-start gap-2.5 rounded-md px-3 py-2 transition-colors hover:bg-slate-50">
            <span className="text-xs text-slate-500 font-mono whitespace-nowrap mt-0.5 w-[52px] shrink-0">{time}</span>
            <div className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${dotColors[severity]}`} />
            <div className="flex-1 min-w-0">
                <p className="truncate text-xs leading-relaxed text-slate-700">{message}</p>
                {service && <span className="text-xs text-slate-500 font-mono">{service}</span>}
            </div>
            <span className={`text-2xs font-medium px-1.5 py-0.5 rounded border shrink-0 ${badgeColors[severity]}`}>
                {badgeLabels[severity]}
            </span>
        </div>
    );
}

interface FeedColumnProps {
    title: string;
    icon: React.ReactNode;
    items: FeedItemData[];
    linkHref: string;
    linkText: string;
}

function FeedColumn({ title, icon, items, linkHref, linkText }: FeedColumnProps) {
    return (
        <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                    {icon}
                    <span className="text-sm font-semibold text-slate-800">{title}</span>
                </div>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-500">{items.length}</span>
            </div>
            <div className="flex min-h-[130px] flex-1 flex-col py-1">
                {items.length === 0 && <p className="m-auto px-4 py-6 text-center text-xs text-slate-500">No recent entries available</p>}
                {items.map((item, i) => (
                    <FeedItem key={i} {...item} />
                ))}
            </div>
            <div className="border-t border-border bg-slate-50/50 px-3.5 py-2">
                <Link href={linkHref} className="flex items-center gap-1 text-2xs font-medium text-indigo-600 transition-colors hover:text-indigo-700">
                    {linkText} →
                </Link>
            </div>
        </div>
    );
}

function formatTime(iso: string): string {
    try {
        const d = new Date(iso);
        return d.toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
        return "—";
    }
}

function mapEventSeverity(sev: string): FeedSeverity {
    if (sev === "critical" || sev === "error") return "critical";
    if (sev === "warning") return "warning";
    if (sev === "success" || sev === "resolved") return "success";
    return "info";
}

export function OperationsFeed() {
    const [anomalyFeed, setAnomalyFeed] = useState<FeedItemData[]>([]);
    const [remediationFeed, setRemediationFeed] = useState<FeedItemData[]>([]);
    const [deploymentFeed, setDeploymentFeed] = useState<FeedItemData[]>([]);
    const [aiReasoningFeed, setAiReasoningFeed] = useState<FeedItemData[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const [eventsRes, remHistory, incidentsRes, deploymentsRes] = await Promise.all([
                    getRecentEvents().catch(() => ({ events: [], total: 0 })),
                    getRemediationHistory().catch(() => ({ history: [], total: 0 })),
                    getIncidents().catch(() => ({ incidents: [], total: 0 })),
                    getDeployments().catch(() => []),
                ]);

                // Anomaly feed from events
                const anomalies: FeedItemData[] = (eventsRes.events || []).slice(0, 5).map((e: StreamEvent) => ({
                    time: formatTime(e.timestamp),
                    message: e.title || e.detail,
                    service: e.source,
                    severity: mapEventSeverity(e.severity),
                }));
                setAnomalyFeed(anomalies);

                // Remediation feed from history
                const rems: FeedItemData[] = (remHistory.history || []).slice(0, 5).map((r: RemediationResult) => ({
                    time: formatTime(r.timestamp),
                    message: `${r.action}: ${r.message}`,
                    service: r.target,
                    severity: r.status === "success" ? "success" as FeedSeverity : "warning" as FeedSeverity,
                }));
                setRemediationFeed(rems);

                // Deployment feed from deployments
                const deps: FeedItemData[] = (deploymentsRes || []).slice(0, 5).map((d: DeploymentInfo) => ({
                    time: d.age || "—",
                    message: `Deployed ${d.name} (${d.ready}/${d.replicas} ready)`,
                    service: d.namespace,
                    severity: d.ready === d.replicas ? "success" as FeedSeverity : "warning" as FeedSeverity,
                }));
                setDeploymentFeed(deps);

                // AI Reasoning feed from incidents
                const aiItems: FeedItemData[] = (incidentsRes.incidents || []).slice(0, 5).map((inc: Incident) => ({
                    time: formatTime(inc.startedAt),
                    message: `${inc.title} — ${inc.rootCause || "Analyzing..."}`,
                    service: inc.service,
                    severity: mapEventSeverity(inc.severity),
                }));
                setAiReasoningFeed(aiItems);
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <div>
            <div className="flex items-center justify-between mb-3">
                <h2 className="panel-heading">Recent operations activity</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
                <FeedColumn
                    title="Anomaly Feed"
                    icon={<AlertTriangle className="w-3.5 h-3.5 text-red-400" />}
                    items={anomalyFeed}
                    linkHref="/incidents"
                    linkText="View all anomalies"
                />
                <FeedColumn
                    title="Remediation Feed"
                    icon={<Wrench className="w-3.5 h-3.5 text-emerald-400" />}
                    items={remediationFeed}
                    linkHref="/remediation"
                    linkText="View all remediations"
                />
                <FeedColumn
                    title="Deployment Feed"
                    icon={<GitBranch className="w-3.5 h-3.5 text-blue-400" />}
                    items={deploymentFeed}
                    linkHref="/deployments"
                    linkText="View all deployments"
                />
                <FeedColumn
                    title="AI Reasoning Feed"
                    icon={<Brain className="w-3.5 h-3.5 text-purple-400" />}
                    items={aiReasoningFeed}
                    linkHref="/ai"
                    linkText="View full AI reasoning"
                />
            </div>
        </div>
    );
}
