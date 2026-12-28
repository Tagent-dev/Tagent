"use client";

import { useEffect, useRef, useState } from "react";

interface DropdownProps {
    label: string;
    value?: string;
    options: { value: string; label: string }[];
    onChange?: (value: string) => void;
    width?: number;
}

const triggerClass = "flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2";
const menuClass = "absolute right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-white py-1.5 shadow-card";
const itemClass = "flex w-full items-center px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500";

export function Dropdown({ label, value, options, onChange, width = 160 }: DropdownProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        }
        if (open) document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, [open]);

    const display = value ? (options.find(o => o.value === value)?.label ?? label) : label;

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
                className={triggerClass}
            >
                {display}
                <svg width="9" height="9" viewBox="0 0 12 12" fill="none" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>
                    <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>
            {open && (
                <div className={menuClass} style={{ minWidth: width }} role="listbox">
                    {options.map(opt => (
                        <button
                            type="button"
                            role="option"
                            aria-selected={value === opt.value}
                            key={opt.value}
                            onClick={() => {
                                onChange?.(opt.value);
                                setOpen(false);
                            }}
                            className={`${itemClass} justify-between ${value === opt.value ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
                        >
                            <span>{opt.label}</span>
                            {value === opt.value && (
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12" />
                                </svg>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
interface MultiSelectDropdownProps {
    label: string;
    options: { value: string; label: string }[];
    selected: string[];
    onChange: (selected: string[]) => void;
    width?: number;
}

export function MultiSelectDropdown({ label, options, selected, onChange, width = 180 }: MultiSelectDropdownProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        }
        if (open) document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, [open]);

    const toggle = (v: string) => {
        if (selected.includes(v)) onChange(selected.filter(s => s !== v));
        else onChange([...selected, v]);
    };

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
                className={triggerClass}
            >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-0.5">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
                {label}
                <svg width="9" height="9" viewBox="0 0 12 12" fill="none" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>
                    <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>
            {open && (
                <div className={menuClass} style={{ minWidth: width }} role="listbox" aria-multiselectable="true">
                    {options.map(opt => {
                        const isSelected = selected.includes(opt.value);
                        return (
                            <button
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                key={opt.value}
                                onClick={() => toggle(opt.value)}
                                className={`${itemClass} gap-2 text-slate-700`}
                            >
                                <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${isSelected ? "border-indigo-600 bg-indigo-600" : "border-slate-300 bg-white"}`}>
                                    {isSelected && (
                                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="20 6 9 17 4 12" />
                                        </svg>
                                    )}
                                </span>
                                {opt.label}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
