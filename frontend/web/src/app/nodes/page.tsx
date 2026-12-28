"use client";

import { AIRecommendationsPanel } from "@/components/nodes/AIRecommendationsPanel";
import { NodesOverview } from "@/components/nodes/NodesOverview";

export default function NodesPage() {
    return <div className="flex-1 overflow-y-auto bg-slate-50/60 text-slate-900">
        <NodesOverview />
        {/* Risk predictions from the AI Engine stay available below the inventory. */}
        <div className="mx-auto max-w-[1600px] px-4 pb-6 lg:px-6"><AIRecommendationsPanel /></div>
    </div>;
}
