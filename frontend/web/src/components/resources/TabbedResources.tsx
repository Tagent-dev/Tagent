"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { ResourceTable } from "./ResourceTable";

// One page, several related resource lists as tabs (e.g. RBAC: Roles,
// RoleBindings, ClusterRoles, ClusterRoleBindings). Each tab is a
// ResourceTable, so data, filters and states behave the same everywhere.

export interface ResourceTab {
    id: string;
    label: string;
    /** A resource list. Omit when `content` is given. */
    props?: React.ComponentProps<typeof ResourceTable>;
    /** A custom view instead of a list (for example the RBAC analyzer). */
    content?: React.ReactNode;
}

export function TabbedResources({ tabs, label }: { tabs: ResourceTab[]; label: string }) {
    const [active, setActive] = useState(tabs[0].id);
    const tab = tabs.find(t => t.id === active) ?? tabs[0];
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div role="tablist" aria-label={label} className="scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-border bg-white px-4 pt-2 sm:px-6">
                {tabs.map(t => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={t.id === active}
                        onClick={() => setActive(t.id)}
                        className={cn(
                            "-mb-px shrink-0 whitespace-nowrap rounded-t-md border-b-2 px-3 py-3 text-sm transition-colors",
                            t.id === active ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-900",
                        )}
                    >
                        {t.label}
                    </button>
                ))}
            </div>
            {/* key forces a fresh table (and fetch) per tab */}
            {tab.content ? <div key={tab.id} className="flex min-h-0 flex-1 flex-col">{tab.content}</div> : tab.props ? <ResourceTable key={tab.id} {...tab.props} /> : null}
        </div>
    );
}
