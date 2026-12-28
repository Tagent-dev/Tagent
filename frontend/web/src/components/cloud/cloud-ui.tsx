"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small shared pieces for the Cloud accounts page (light, hairline cards). */

export function Panel({ title, subtitle, action, children, className }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
    return <section className={cn("rounded-xl bg-white ring-1 ring-inset ring-slate-200", className)}>
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <div><h2 className="text-sm font-semibold text-slate-900">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}</div>{action}
        </header>
        <div className="p-5">{children}</div>
    </section>;
}

export type Tone = "ok" | "warn" | "bad" | "info" | "idle";
const PILL: Record<Tone, string> = {
    ok: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", warn: "bg-amber-50 text-amber-800 ring-amber-600/20",
    bad: "bg-red-50 text-red-700 ring-red-600/20", info: "bg-blue-50 text-blue-700 ring-blue-600/20", idle: "bg-slate-100 text-slate-600 ring-slate-500/20",
};
const DOT: Record<Tone, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500", info: "bg-blue-500", idle: "bg-slate-400" };

export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
    return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", PILL[tone])}>
        <span className={cn("h-1.5 w-1.5 rounded-full", DOT[tone])} aria-hidden />{children}</span>;
}

export function Dot({ tone }: { tone: Tone }) { return <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[tone])} aria-hidden />; }

/** CloudFormation status to a tone. */
export function stackTone(s: string): Tone {
    if (s.includes("FAILED") || s.includes("ROLLBACK")) return "bad";
    if (s.endsWith("_IN_PROGRESS")) return "info";
    if (s.startsWith("DELETE")) return "idle";
    return s.endsWith("_COMPLETE") ? "ok" : "warn";
}

export function SummaryCard({ label, value, lines, icon, tone = "idle" }: { label: string; value: string; lines: string[]; icon: React.ReactNode; tone?: Tone }) {
    return <section className="rounded-xl bg-white p-4 ring-1 ring-inset ring-slate-200">
        <div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-slate-500">{label}</p>{icon}</div>
        <p className="mt-1 truncate text-lg font-semibold tracking-tight text-slate-900" title={value}>{value}</p>
        {lines.filter(Boolean).map((l, i) => <p key={i} className={cn("mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500", i === lines.length - 1 && i > 0 && "mt-2 border-t border-slate-100 pt-2")} title={l}>
            {i === lines.length - 1 && i > 0 && <Dot tone={tone} />}{l}</p>)}
    </section>;
}

export function CopyIcon({ text, label }: { text: string; label: string }) {
    const [done, setDone] = useState(false);
    return <button type="button" aria-label={label} title={label} onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}
        className="inline-flex rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
        {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}</button>;
}

export function timeAgo(iso?: string): string {
    if (!iso) return "—";
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (!isFinite(s) || s < 0) return "—";
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} d ago`;
}

export const inputClass = "h-9 w-full rounded-lg border-0 bg-white px-3 text-sm text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500";
