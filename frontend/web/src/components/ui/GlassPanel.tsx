"use client";

import { cn } from "@/lib/utils";

interface GlassPanelProps {
    title?: string;
    subtitle?: string;
    live?: boolean;
    action?: React.ReactNode;
    className?: string;
    children: React.ReactNode;
    noPadding?: boolean;
}

export function GlassPanel({ title, subtitle, live, action, className, children, noPadding }: GlassPanelProps) {
    return (
        <div className={cn("overflow-hidden rounded-xl border border-border bg-white shadow-card", className)}>
            {(title || action) && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                    <div className="flex items-center gap-3">
                        <div>
                            <h3 className="panel-heading">{title}</h3>
                            {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
                        </div>
                        {live && (
                            <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                                <span className="text-2xs font-medium text-emerald-700">Live</span>
                            </div>
                        )}
                    </div>
                    {action}
                </div>
            )}
            <div className={cn(!noPadding && "p-5")}>
                {children}
            </div>
        </div>
    );
}
