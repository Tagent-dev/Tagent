"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, ChevronRight, Loader2, Search, WifiOff } from "lucide-react";
import { executeRemediation, type Incident } from "@/lib/api";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

const order: Record<Incident["severity"], number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function IncidentAnalysisPanel({ incidents, loading }: { incidents: Incident[] | null; loading: boolean }) {
    const ranked = [...(incidents ?? [])].sort((a, b) => order[a.severity] - order[b.severity]);
    const incident = ranked[0] || null;
    const [remediating, setRemediating] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
    useEffect(() => { setResult(null); }, [incident?.id]);

    async function handleRemediate() {
        if (!incident || remediating) return;
        if (!confirm("Request a restart of the affected pod " + incident.namespace + "/" + incident.service + "?")) return;
        setRemediating(true);
        setResult(null);
        try {
            const response = await executeRemediation({ action: "restart-pod", namespace: incident.namespace, target: incident.service, dry_run: false, incident_id: incident.id });
            setResult({ ok: response.status === "success" || response.status === "pending", message: response.message || response.status });
        } catch (error) {
            setResult({ ok: false, message: error instanceof Error ? error.message : "Remediation failed" });
        } finally {
            setRemediating(false);
        }
    }

    return (
        <section className="overview-investigation flex min-h-[310px] flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div><h3 className="panel-heading">Priority investigation</h3><p className="mt-1 text-xs text-slate-500">Highest-severity active incident</p></div>
                <Link href="/incidents" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Incidents <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {!incident ? (
                <div className="flex min-h-[230px] flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                    <span className={"flex h-12 w-12 items-center justify-center rounded-xl " + (incidents === null ? "bg-slate-100 text-slate-500" : "bg-emerald-50 text-emerald-600")}>
                        {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : incidents === null ? <WifiOff className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
                    </span>
                    <h4 className="mt-4 text-base font-semibold text-slate-900">{loading ? "Checking active incidents" : incidents === null ? "Monitoring unavailable" : "No active incidents"}</h4>
                    <p className="mt-1 max-w-[260px] text-sm text-slate-500">{loading ? "Waiting for the monitoring service." : incidents === null ? "Incident data will appear when the service reconnects." : "Your incident queue is clear. Tagent continues to monitor the cluster."}</p>
                    <Link href="/incidents" className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700">Open incident center <ArrowRight className="h-4 w-4" /></Link>
                </div>
            ) : (
                <>
                    <div className="space-y-2 px-4 py-3">
                        <div className="flex items-start gap-2">
                            <span className="hidden"><AlertCircle className="h-5 w-5" /></span>
                            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={incident.severity} /><span className="text-xs capitalize text-slate-500">{incident.status}</span></div><Link href={"/incidents/" + encodeURIComponent(incident.id)} className="mt-2 block text-sm font-semibold leading-snug text-slate-950 hover:text-indigo-700">{incident.title}</Link><p className="mt-1 truncate font-mono text-xs text-slate-500">{incident.namespace}/{incident.service}</p></div>
                        </div>
                        <div className="rounded-lg border border-violet-200 bg-violet-50/70 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><Search className="h-3.5 w-3.5 text-indigo-600" />Root cause</h4>{typeof incident.confidence === "number" && <span className="rounded-full border border-violet-200 bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900">{incident.confidence}% confidence</span>}</div>
                            <p className="mt-1 line-clamp-3 text-xs leading-snug text-slate-600">{incident.rootCause || "Root cause analysis is awaiting evidence."}</p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
                            <div><p className="font-semibold text-slate-700">Evidence</p><p className="mt-1">{incident.evidence?.length ?? 0} signals</p></div>
                            <div><p className="font-semibold text-slate-700">Blast radius</p><p className="mt-1">{incident.blastRadius ? incident.blastRadius.length + " reported services" : "Awaiting analysis"}</p></div>
                        </div>
                        {incident.evidence?.length ? <ul className="list-disc space-y-1 pl-4">{incident.evidence.slice(0, 2).map((item, index) => <li key={index} className="line-clamp-2 text-xs leading-relaxed text-slate-600">{item}</li>)}</ul> : null}
                        {result && <p role="status" className={"rounded-lg border p-2.5 text-xs " + (result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700")}>{result.message}</p>}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border bg-slate-50/60 px-4 py-3">
                        <Link href={"/incidents/" + encodeURIComponent(incident.id)} className="action-primary investigation-action flex-1">View investigation <ChevronRight className="h-4 w-4" /></Link>
                        <button onClick={handleRemediate} disabled={remediating} className="action-secondary">{remediating ? "Requesting…" : "Request pod restart"}</button>
                    </div>
                </>
            )}
        </section>
    );
}
