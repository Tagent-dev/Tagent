"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { getIncident, type Incident } from "@/lib/api";
import { timeAgo } from "@/lib/utils";
import { ArrowLeft, FileWarning, Loader2, Radio, WifiOff } from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

export default function IncidentDetailPage() {
    const params = useParams<{ id: string }>();
    const [incident, setIncident] = useState<Incident | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => { async function fetchData() { try { setIncident(await getIncident(params.id)); setError(null); } catch (e: unknown) { setError(e instanceof Error ? e.message : "Unable to load incident"); } finally { setLoading(false); } } fetchData(); }, [params.id]);

    if (loading) return <CenteredState icon={<Loader2 className="h-5 w-5 animate-spin text-indigo-600" />} title="Loading incident" body="Gathering evidence and live cluster context…" />;
    if (!incident) return <CenteredState icon={<WifiOff className="h-5 w-5 text-amber-600" />} title="Incident unavailable" body={error || "The requested incident could not be found."} action />;

    const severity = (incident.severity in { critical: 1, high: 1, medium: 1, low: 1 } ? incident.severity : "info") as "critical" | "high" | "medium" | "low";
    const confidence = Math.round((incident.confidence || 0) * 100);

    return (
        <div className="scrollbar flex-1 overflow-y-auto bg-background">
            <header className="border-b border-border bg-white px-5 py-5 sm:px-6">
                <Link href="/incidents" className="mb-3 inline-flex items-center gap-1.5 rounded text-xs font-medium text-slate-500 transition-colors hover:text-indigo-700 focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft className="h-3.5 w-3.5" />Back to incidents</Link>
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start"><div className="min-w-0"><div className="flex items-center gap-2"><FileWarning className="h-5 w-5 text-indigo-600" /><h2 className="text-xl font-semibold tracking-tight text-slate-950">{incident.title}</h2></div><p className="mt-2 font-mono text-xs text-slate-500">{incident.id} · {incident.namespace}/{incident.service} · {timeAgo(incident.startedAt)}</p></div><div className="flex gap-2"><SeverityBadge severity={severity} /><span className={`rounded-md border px-2 py-1 text-xs font-semibold capitalize ${incident.status === "resolved" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-indigo-200 bg-indigo-50 text-indigo-700"}`}>{incident.status}</span></div></div>
            </header>

            <div className="space-y-5 px-5 py-5 sm:px-6"><div className="grid grid-cols-1 gap-4 lg:grid-cols-3"><div className="space-y-4 lg:col-span-2"><Panel title="Evidence" description="Signals collected from the live cluster and monitoring sources.">{(incident.evidence || []).length === 0 ? <EmptyLine text="No evidence returned by the backend." /> : <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700">{incident.evidence!.map((line, index) => <div key={`${index}-${line}`}><span className="mr-3 text-slate-500">{String(index + 1).padStart(2, "0")}</span>{line}</div>)}</div>}</Panel><Panel title="Blast radius" description="Resources currently reported as affected by this incident.">{(incident.blastRadius || []).length === 0 ? <EmptyLine text="No affected resources reported." /> : <div className="flex flex-wrap gap-2">{incident.blastRadius!.map(b => <span key={b} className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-mono text-xs text-amber-800">{b}</span>)}</div>}</Panel></div>
                <div className="space-y-4"><Panel title="Root cause" description="Tagent's current evidence-backed conclusion."><p className="text-sm leading-relaxed text-slate-700">{incident.rootCause || "The backend has not identified a root cause yet."}</p><div className="mt-4"><div className="mb-2 flex items-center justify-between text-xs"><span className="text-slate-500">AI confidence</span><span className="font-mono font-semibold text-emerald-700">{confidence}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${confidence}%` }} /></div></div></Panel><Panel title="Live source" description="Current data provenance."><div className="flex items-start gap-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3"><Radio className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" /><p className="text-xs leading-relaxed text-indigo-950">This incident is derived from the current Discovery Service cluster snapshot.</p></div></Panel></div></div></div>
        </div>
    );
}

function Panel({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) { return <section className="overflow-hidden rounded-xl border border-border bg-white shadow-card"><div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold text-slate-900">{title}</h2>{description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}</div><div className="p-4">{children}</div></section>; }
function EmptyLine({ text }: { text: string }) { return <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">{text}</p>; }
function CenteredState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action?: boolean }) { return <div className="flex flex-1 items-center justify-center bg-background p-6"><div className="w-full max-w-sm rounded-xl border border-border bg-white p-8 text-center shadow-card"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-50">{icon}</span><h1 className="mt-4 text-base font-semibold text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">{body}</p>{action && <Link href="/incidents" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Back to incidents</Link>}</div></div>; }
