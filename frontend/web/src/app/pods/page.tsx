"use client";

import { WorkloadIntelligence } from "@/components/workload/WorkloadIntelligence";

export default function PodsPage() {
    return (
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-slate-900">
            <WorkloadIntelligence />
        </main>
    );
}
