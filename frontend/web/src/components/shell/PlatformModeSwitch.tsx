"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Radio } from "lucide-react";
import { getPlatformMode, openPlatform } from "@/lib/platform-mode";

function TagentMark({ className = "h-5 w-5" }: { className?: string }) {
    return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z" />
        <path d="m3 7 9 5 9-5M12 12v10M7 5l10 14M17 5 7 19" />
        <circle cx="12" cy="12" r="3" fill="currentColor" stroke="white" />
    </svg>;
}

export function PlatformModeSwitch() {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const mode = getPlatformMode();

    useEffect(() => {
        if (!open) return;
        panel.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
        const onPointer = (event: PointerEvent) => {
            if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
        };
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
    }, [open]);

    return <div className="relative shrink-0">
        <button ref={trigger} type="button" onClick={() => setOpen(value => !value)} aria-label="Choose platform environment" aria-haspopup="menu" aria-expanded={open}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-2.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 sm:text-sm">
            <TagentMark className="h-4 w-4 text-indigo-600" />
            <span>{mode === "demo" ? "Tagent Demo" : "Live platform"}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        </button>
        {open && <div ref={panel} role="menu" aria-label="Platform environment" onKeyDown={event => {
            const buttons = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button") || []);
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus(); }
            if (event.key === "Tab") setOpen(false);
        }} className="absolute right-0 top-full z-50 mt-2 w-[280px] max-w-[calc(100vw-24px)] rounded-xl border border-border bg-white p-1.5 shadow-elevated">
            {(["demo", "live"] as const).map(value => {
                return <button key={value} type="button" role="menuitemradio" aria-checked={mode === value} onClick={() => {
                    setOpen(false);
                    if (mode !== value) openPlatform(value);
                    else trigger.current?.focus();
                }} className="flex w-full items-start gap-3 rounded-lg p-3 text-left hover:bg-slate-50 focus:bg-indigo-50">
                    {value === "demo" ? <TagentMark className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" /> : <Radio className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />}
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{value === "demo" ? "Tagent Demo" : "Live platform"}</span><span className="mt-0.5 block text-xs text-slate-500">{value === "demo" ? "Explore an interactive sample cluster" : "Your connected Kubernetes environment"}</span></span>
                    {mode === value && <Check className="mt-0.5 h-4 w-4 text-indigo-600" />}
                </button>;
            })}
        </div>}
    </div>;
}
