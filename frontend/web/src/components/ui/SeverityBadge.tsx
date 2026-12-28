"use client";

import { cn } from "@/lib/utils";

const severityStyles = {
    critical: "border-red-200 bg-red-50 text-red-700",
    high: "border-orange-200 bg-orange-50 text-orange-700",
    medium: "border-amber-200 bg-amber-50 text-amber-700",
    low: "border-blue-200 bg-blue-50 text-blue-700",
    warning: "border-amber-200 bg-amber-50 text-amber-700",
    info: "border-cyan-200 bg-cyan-50 text-cyan-700",
    success: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

interface SeverityBadgeProps {
    severity: keyof typeof severityStyles;
    className?: string;
}

export function SeverityBadge({ severity, className }: SeverityBadgeProps) {
    return (
        <span className={cn(
            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium capitalize",
            severityStyles[severity] || severityStyles.info,
            className
        )}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
            {severity}
        </span>
    );
}
