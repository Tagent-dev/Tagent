"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared building blocks for the node pages (light, hairline-border cards). */

export function Card({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
    return <section className={cn("rounded-lg border border-slate-200 bg-white shadow-card", className)}>
        {title && <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <h3 className="whitespace-nowrap text-xs font-semibold text-slate-900">{title}</h3>{action}
        </header>}
        <div className="p-3.5">{children}</div>
    </section>;
}

export type Tone = "ok" | "warn" | "bad" | "info" | "idle";
const TONE: Record<Tone, string> = {
    ok: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    warn: "bg-amber-50 text-amber-800 ring-amber-600/20",
    bad: "bg-red-50 text-red-700 ring-red-600/20",
    info: "bg-blue-50 text-blue-700 ring-blue-600/20",
    idle: "bg-slate-100 text-slate-600 ring-slate-500/20",
};
const DOT: Record<Tone, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500", info: "bg-blue-500", idle: "bg-slate-400" };

export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
    return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONE[tone])}>
        <span className={cn("h-1.5 w-1.5 rounded-full", DOT[tone])} aria-hidden />{children}
    </span>;
}

export function KV({ items }: { items: { label: string; value?: string | number | null; mono?: boolean }[] }) {
    return <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(i => <div key={i.label} className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{i.label}</dt>
            <dd className={cn("mt-0.5 truncate text-sm text-slate-900", i.mono && "font-mono text-xs")} title={i.value ? String(i.value) : undefined}>{i.value === undefined || i.value === null || i.value === "" ? <span className="text-slate-400">—</span> : i.value}</dd>
        </div>)}
    </dl>;
}

/** Usage bar with an optional second marker (e.g. requests vs limits). */
export function Meter({ label, percent, detail, tone }: { label: string; percent: number | null; detail: string; tone?: Tone }) {
    const p = percent === null ? null : Math.max(0, Math.min(100, percent));
    const t: Tone = tone ?? (p === null ? "idle" : p >= 90 ? "bad" : p >= 75 ? "warn" : "ok");
    const bar = { ok: "bg-indigo-500", warn: "bg-amber-500", bad: "bg-red-500", info: "bg-blue-500", idle: "bg-slate-300" }[t];
    return <div>
        <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">{label}</span>
            <span className="font-mono text-xs text-slate-500">{p === null ? "n/a" : `${p}%`}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" title={detail} aria-label={label} aria-valuenow={p ?? undefined} aria-valuemin={0} aria-valuemax={100}>
            {p !== null && <div className={cn("h-full rounded-full transition-[width] duration-300", bar)} style={{ width: `${p}%` }} />}
        </div>
        <p className="sr-only">{detail}</p>
    </div>;
}

export function Stat({ label, value, sub, tone = "idle" }: { label: string; value: string; sub?: string; tone?: Tone }) {
    return <div className="reference-stat">
        <p className="reference-stat-label">{label}</p>
        <p className="reference-stat-value">{value}</p>
        {sub && <p className={cn("mt-2 text-xs", tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-700" : tone === "ok" ? "text-emerald-700" : "text-slate-500")}>{sub}</p>}
    </div>;
}

export function Empty({ icon: Icon, title, hint }: { icon: React.ComponentType<{ className?: string }>; title: string; hint?: string }) {
    return <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
        <Icon className="h-8 w-8 text-slate-300" />
        <p className="mt-3 text-sm font-medium text-slate-700">{title}</p>
        {hint && <p className="mt-1 max-w-md text-xs text-slate-500">{hint}</p>}
    </div>;
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
    const [done, setDone] = useState(false);
    return <button type="button" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
        {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : label}
    </button>;
}

/** Parse Kubernetes quantities (cpu "250m", memory "7824144Ki") into base units. */
export function parseQuantity(q?: string): number | null {
    if (!q) return null;
    const m = /^([0-9.]+)([a-zA-Z]*)$/.exec(q.trim());
    if (!m) return null;
    const n = parseFloat(m[1]);
    const mult: Record<string, number> = {
        "": 1, m: 1e-3, n: 1e-9, u: 1e-6, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12,
        Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4,
    };
    return m[2] in mult ? n * mult[m[2]] : null;
}

export function formatBytes(n: number | null): string {
    if (n === null) return "—";
    const u = ["B", "KiB", "MiB", "GiB", "TiB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

export function formatCores(n: number | null): string {
    if (n === null) return "—";
    return n < 1 ? `${Math.round(n * 1000)}m` : `${Number(n.toFixed(2))} cores`;
}

export function timeAgo(iso?: string): string {
    if (!iso) return "—";
    const t = new Date(iso).getTime();
    if (!t || t < 0) return "—";
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
}

/** used / total as a whole percent, or null when either side is unknown. */
export function percentOf(used: number | null, total: number | null): number | null {
    if (used === null || total === null || total <= 0) return null;
    return Math.round((used / total) * 100);
}

/** Node age from created_at, falling back to a Go duration such as "312h0m0s". */
export function nodeAge(createdAt?: string, goDuration?: string): string {
    if (createdAt) {
        const s = (Date.now() - new Date(createdAt).getTime()) / 1000;
        if (s > 0) return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
    }
    const h = goDuration ? /^(\d+)h/.exec(goDuration) : null;
    if (h) { const n = parseInt(h[1]); return n >= 24 ? `${Math.floor(n / 24)}d` : `${n}h`; }
    return goDuration || "—";
}

/** One status for a node: NotReady beats pressure, pressure beats cordoned. */
export function nodeHealth(n: { status: string; unschedulable?: boolean; pressure?: string[] }): { tone: Tone; label: string } {
    if (n.status !== "Ready") return { tone: "bad", label: n.status || "Unknown" };
    if (n.pressure && n.pressure.length) return { tone: "warn", label: n.pressure[0] };
    if (n.unschedulable) return { tone: "info", label: "Cordoned" };
    return { tone: "ok", label: "Ready" };
}

/** Conditions where True is good (Ready) versus bad (MemoryPressure, DiskPressure, ...). */
export function conditionOk(type: string, status: string): boolean {
    return type === "Ready" ? status === "True" : status !== "True";
}

/** Underline tabs with keyboard support (arrow keys move between tabs). */
export function Tabs<T extends string>({ tabs, value, onChange, label }: {
    tabs: { key: T; label: string; count?: number; alert?: boolean }[]; value: T; onChange: (t: T) => void; label: string;
}) {
    return <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-200"
        onKeyDown={e => {
            const i = tabs.findIndex(t => t.key === value);
            if (e.key === "ArrowRight") onChange(tabs[(i + 1) % tabs.length].key);
            if (e.key === "ArrowLeft") onChange(tabs[(i - 1 + tabs.length) % tabs.length].key);
        }}>
        {tabs.map(t => <button key={t.key} role="tab" aria-selected={value === t.key} tabIndex={value === t.key ? 0 : -1} onClick={() => onChange(t.key)}
            className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500",
                value === t.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")}>
            {t.label}
            {t.count !== undefined && <span className={cn("rounded-full px-1.5 py-px font-mono text-xs", t.alert ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600")}>{t.count}</span>}
        </button>)}
    </div>;
}

export const selectClass = "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
