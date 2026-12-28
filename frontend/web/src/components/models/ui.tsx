"use client";

import { useEffect, useRef } from "react";
import { Check, Copy, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Small, consistent building blocks for the AI Models product surface. */

export function StatusPill({ tone, children }: { tone: "active" | "ready" | "idle" | "soon" | "warn"; children: React.ReactNode }) {
    const styles = {
        active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
        ready: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
        idle: "bg-slate-50 text-slate-600 ring-slate-500/15",
        soon: "bg-slate-50 text-slate-400 ring-slate-400/15",
        warn: "bg-amber-50 text-amber-700 ring-amber-600/20",
    }[tone];
    return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", styles)}>
        {tone === "active" && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
        {children}
    </span>;
}

export function Button({ variant = "secondary", size = "md", className, ...props }:
    React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }) {
    const v = {
        primary: "bg-indigo-600 text-white shadow-sm hover:bg-indigo-500 focus-visible:ring-indigo-500",
        secondary: "bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 focus-visible:ring-indigo-500",
        ghost: "text-slate-600 hover:bg-slate-100 focus-visible:ring-indigo-500",
        danger: "bg-white text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50 focus-visible:ring-red-500",
    }[variant];
    const s = size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-sm";
    return <button {...props} className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-45", v, s, className)} />;
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
    return <label className="block">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        <div className="mt-1.5">{children}</div>
        {hint && <span className="mt-1 block text-xs leading-4 text-slate-500">{hint}</span>}
    </label>;
}

export const inputClass = "h-9 w-full rounded-lg border-0 bg-white px-3 text-sm text-slate-900 shadow-sm ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500";

export function CopyBlock({ text, label }: { text: string; label?: string }) {
    const [copied, setCopied] = useState(false);
    return <div className="group relative rounded-lg bg-slate-950 p-3 pr-10">
        {label && <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>}
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs leading-5 text-slate-100">{text}</pre>
        <button type="button" aria-label="Copy" onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            className="absolute right-2 top-2 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
    </div>;
}

/** Right-side sheet with focus handling and Escape to close. */
export function Sheet({ open, onClose, title, subtitle, icon, children, footer }: {
    open: boolean; onClose: () => void; title: string; subtitle?: string; icon?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode;
}) {
    const panel = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (!open) return;
        const prev = document.activeElement as HTMLElement | null;
        panel.current?.focus();
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
        window.addEventListener("keydown", onKey);
        return () => { window.removeEventListener("keydown", onKey); prev?.focus(); };
    }, [open]);
    if (!open) return null;
    return <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
        <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
        <div ref={panel} tabIndex={-1} className="relative flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl outline-none animate-slide-up motion-reduce:animate-none">
            <div className="flex items-start gap-3 border-b border-slate-200 px-6 py-5">
                {icon}
                <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-slate-900">{title}</h2>{subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}</div>
                <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-6 py-4">{footer}</div>}
        </div>
    </div>;
}

export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
    return <div className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">{n}</span>
        <div className="min-w-0 flex-1 pb-1"><p className="text-sm font-medium text-slate-900">{title}</p><div className="mt-2 space-y-2 text-sm text-slate-600">{children}</div></div>
    </div>;
}
