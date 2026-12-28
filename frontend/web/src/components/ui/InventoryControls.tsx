"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Columns3, Download } from "lucide-react";

export function exportCsv(filename: string, headers: string[], rows: (string | number)[][]) {
    const cell = (value: string | number) => {
        const string = String(value);
        const safe = /^[=+@-]/.test(string) ? "'" + string : string;
        return '"' + safe.replace(/"/g, '""') + '"';
    };
    const content = [headers, ...rows].map(row => row.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ExportButton({ onClick }: { onClick: () => void }) {
    return <button onClick={onClick} className="inventory-button"><Download className="h-3.5 w-3.5" />Export CSV</button>;
}
export function ColumnPicker({ columns, hidden, onChange }: { columns: string[]; hidden: string[]; onChange: (value: string[]) => void }) {
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState({ top: 0, left: 0 });
    const container = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const close = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
        const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
        document.addEventListener("pointerdown", close); document.addEventListener("keydown", key);
        return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
    }, [open]);
    return <div ref={container} className="relative"><button onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setPosition({ top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 320)), left: Math.max(8, rect.right - 208) }); setOpen(!open); }} aria-expanded={open} className="inventory-button"><Columns3 className="h-3.5 w-3.5" />Columns<ChevronDown className="h-3 w-3" /></button>
        {open && <div style={position} className="fixed z-[60] max-h-[310px] w-52 space-y-1 overflow-y-auto rounded-lg border border-border bg-white p-2 shadow-elevated">{columns.map(column => <label key={column} className="flex cursor-pointer items-center gap-2 rounded p-1.5 text-xs text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={!hidden.includes(column)} onChange={() => onChange(hidden.includes(column) ? hidden.filter(item => item !== column) : [...hidden, column])} className="accent-indigo-600" />{column}</label>)}</div>}
    </div>;
}
