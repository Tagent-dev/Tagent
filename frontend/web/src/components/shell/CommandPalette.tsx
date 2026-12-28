"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search } from "lucide-react";
import { useSessionAccount } from "@/components/AuthGate";
import { NAV_SECTIONS } from "./navConfig";

// Jump-to-page palette (⌘K / Ctrl+K). Searches the pages in the sidebar by name,
// group and section. It only navigates; it never changes anything.

interface Entry { href: string; label: string; where: string; icon: React.ComponentType<{ className?: string }> }

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
    const router = useRouter();
    const account = useSessionAccount();
    const [query, setQuery] = useState("");
    const [index, setIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    // Keep the latest onClose without making the effects below depend on it.
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; });

    const entries = useMemo<Entry[]>(() => {
        const out: Entry[] = [];
        for (const s of NAV_SECTIONS) {
            for (const g of s.groups) {
                for (const p of g.pages) {
                    if (p.adminOnly && !account?.is_admin) continue;
                    out.push({ href: p.href, label: p.label, where: `${s.label} / ${g.title}`, icon: p.icon });
                }
            }
        }
        return out;
    }, [account?.is_admin]);

    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return entries;
        const words = q.split(/\s+/);
        return entries
            .map(e => {
                const hay = `${e.label} ${e.where}`.toLowerCase();
                if (!words.every(w => hay.includes(w))) return null;
                // Name matches rank above group/section matches.
                const score = e.label.toLowerCase().startsWith(q) ? 0 : e.label.toLowerCase().includes(q) ? 1 : 2;
                return { e, score };
            })
            .filter((r): r is { e: Entry; score: number } => r !== null)
            .sort((a, b) => a.score - b.score)
            .map(r => r.e);
    }, [entries, query]);

    // Reset and focus once, when the palette opens.
    useEffect(() => {
        if (!open) return;
        setQuery("");
        setIndex(0);
        const prev = document.activeElement as HTMLElement | null;
        document.body.style.overflow = "hidden";
        inputRef.current?.focus();
        return () => { document.body.style.overflow = ""; prev?.focus?.(); };
    }, [open]);

    // Keep the highlighted row in view.
    useEffect(() => {
        listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
    }, [index]);

    if (!open) return null;

    const go = (e: Entry | undefined) => {
        if (!e) return;
        onCloseRef.current();
        router.push(e.href);
    };

    const onKeyDown = (ev: React.KeyboardEvent) => {
        if (ev.key === "Escape") { ev.preventDefault(); onCloseRef.current(); }
        else if (ev.key === "ArrowDown") { ev.preventDefault(); setIndex(i => Math.min(i + 1, Math.max(results.length - 1, 0))); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); setIndex(i => Math.max(i - 1, 0)); }
        else if (ev.key === "Enter") { ev.preventDefault(); go(results[index]); }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/30 px-4 pt-[14vh] backdrop-blur-[2px]"
            onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div role="dialog" aria-modal="true" aria-label="Jump to a page" onKeyDown={onKeyDown}
                className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-white shadow-2xl">
                <div className="flex items-center gap-2.5 border-b border-border px-4">
                    <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={e => { setQuery(e.target.value); setIndex(0); }}
                        placeholder="Jump to a page…"
                        role="combobox"
                        aria-expanded="true"
                        aria-controls="palette-list"
                        aria-activedescendant={results[index] ? `palette-${index}` : undefined}
                        autoComplete="off"
                        spellCheck={false}
                        className="h-12 w-full bg-transparent text-[14px] text-slate-900 outline-none placeholder:text-slate-400"
                    />
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-500">Esc</kbd>
                </div>
                <ul ref={listRef} id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
                    {results.length === 0 && <li className="px-3 py-8 text-center text-xs text-slate-500">No page matches “{query}”.</li>}
                    {results.map((e, i) => {
                        const Icon = e.icon;
                        const active = i === index;
                        return (
                            <li key={e.href} id={`palette-${i}`} data-index={i} role="option" aria-selected={active}
                                onMouseMove={() => setIndex(i)} onClick={() => go(e)}
                                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${active ? "bg-indigo-50" : ""}`}>
                                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-indigo-600" : "text-slate-400"}`} />
                                <span className={`text-xs ${active ? "font-medium text-indigo-700" : "text-slate-800"}`}>{e.label}</span>
                                <span className="ml-auto truncate text-xs text-slate-400">{e.where}</span>
                                {active && <CornerDownLeft className="h-3 w-3 shrink-0 text-indigo-500" aria-hidden />}
                            </li>
                        );
                    })}
                </ul>
                <div className="flex items-center gap-4 border-t border-border bg-slate-50/70 px-4 py-2 text-xs text-slate-500">
                    <span><kbd className="font-sans">↑↓</kbd> move</span>
                    <span><kbd className="font-sans">↵</kbd> open</span>
                    <span className="ml-auto">{results.length} page{results.length === 1 ? "" : "s"}</span>
                </div>
            </div>
        </div>
    );
}
