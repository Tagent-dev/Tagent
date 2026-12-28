import { ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProviderLogo } from "./ProviderLogo";
import { StatusPill } from "./ui";

export type CardState = "active" | "connected" | "available" | "soon";

export interface ProviderCardProps {
    id: string; name: string; description: string; state: CardState;
    sourceLabel: string; chips: string[]; meta?: string; actionLabel: string;
    view?: "grid" | "list"; onClick?: () => void;
}

const STATE_PILL: Record<CardState, { tone: "active" | "ready" | "idle" | "soon"; label: string }> = {
    active: { tone: "active", label: "In use" },
    connected: { tone: "ready", label: "Connected" },
    available: { tone: "idle", label: "Available" },
    soon: { tone: "soon", label: "Coming soon" },
};

/** One provider tile. Everything shown comes from the AI Engine API. */
export function ProviderCard({ id, name, description, state, sourceLabel, chips, meta, actionLabel, view = "grid", onClick }: ProviderCardProps) {
    const soon = state === "soon";
    const pill = STATE_PILL[state];
    const action = !soon && <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-md text-xs font-medium",
        state === "available" ? "px-2 py-1 text-slate-700 ring-1 ring-inset ring-slate-200 group-hover:bg-slate-50" : "text-indigo-600")}>
        {state === "available" && actionLabel.startsWith("Add") && <Plus className="h-3.5 w-3.5" />}{actionLabel}{state !== "available" && <ChevronRight className="h-3.5 w-3.5" />}
    </span>;

    if (view === "list") return <button type="button" onClick={onClick} disabled={soon}
        className={cn("group flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60",
            state === "active" && "bg-indigo-50/40")}>
        <ProviderLogo id={id} name={name} size={36} />
        <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><span className="text-sm font-semibold text-slate-900">{name}</span><StatusPill tone={pill.tone}>{pill.label}</StatusPill></div>
            <p className="truncate text-xs text-slate-500">{description}</p>
        </div>
        <div className="hidden min-w-0 gap-1 lg:flex">{chips.slice(0, 2).map(c => <Chip key={c}>{c}</Chip>)}</div>
        <span className="hidden w-28 text-right text-xs text-slate-500 md:block">{sourceLabel}</span>
        {action}
    </button>;

    return <button type="button" onClick={onClick} disabled={soon}
        className={cn("group relative flex w-full flex-col rounded-xl bg-white p-4 text-left ring-1 ring-inset transition-all duration-150 motion-reduce:transition-none",
            state === "active" ? "ring-2 ring-indigo-500 shadow-sm" : "ring-slate-200 hover:-translate-y-0.5 hover:shadow-md hover:ring-slate-300",
            soon && "cursor-not-allowed opacity-60 hover:translate-y-0 hover:shadow-none")}>
        <div className="flex items-start gap-2">
            <ProviderLogo id={id} name={name} size={36} />
            <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
            <span className="ml-auto text-xs text-slate-500">{sourceLabel}</span>
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">{name}</p>
        <p className="mt-0.5 line-clamp-2 min-h-[40px] text-xs leading-5 text-slate-500">{description}</p>
        <div className="mt-2 flex min-h-[22px] flex-wrap gap-1">{chips.slice(0, 2).map(c => <Chip key={c}>{c}</Chip>)}{chips.length > 2 && <Chip>+{chips.length - 2}</Chip>}</div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <span className="truncate text-xs text-slate-500">{meta || "\u00a0"}</span>
            {action}
        </div>
    </button>;
}

function Chip({ children }: { children: React.ReactNode }) {
    return <span className="max-w-[150px] truncate rounded-md bg-slate-50 px-1.5 py-0.5 font-mono text-xs text-slate-600 ring-1 ring-inset ring-slate-200">{children}</span>;
}
