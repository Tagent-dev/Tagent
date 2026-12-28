"use client";

import { DeploymentStatsRow } from "@/components/deployments/DeploymentStatsRow";
import { DeploymentHealthMatrix } from "@/components/deployments/DeploymentHealthMatrix";
import { AIDeploymentInsights } from "@/components/deployments/AIDeploymentInsights";
import { DependencyImpactMap } from "@/components/deployments/DependencyImpactMap";
import { RolloutTimeline } from "@/components/deployments/RolloutTimeline";
import { VersionIntelligence } from "@/components/deployments/VersionIntelligence";
import { LiveActivityFeed } from "@/components/deployments/LiveActivityFeed";

export default function DeploymentsPage() {
    return (
        <main className="flex-1 overflow-y-auto bg-background text-slate-900">
            <style jsx global>{`
                @keyframes wi-dash { to { stroke-dashoffset: -24; } }
                .wi-flow-medium { stroke-dasharray: 6 4; animation: wi-dash 1.2s linear infinite; }
                @keyframes wi-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
                @media (prefers-reduced-motion: reduce) {
                    .wi-flow-medium { animation: none; }
                }
            `}</style>

            <div className="workspace-page">
                <div><h2 className="page-heading">Deployments</h2><p className="mt-1.5 text-sm text-slate-500">Review replica readiness, deployment changes, and rollout health.</p></div>
                {/* 6 Stat Cards */}
                <DeploymentStatsRow />

                {/* Middle row: Health Matrix + AI Insights */}
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
                    <DeploymentHealthMatrix />
                    <AIDeploymentInsights />
                </div>

                {/* Dependency map gets the full width so nodes have room */}
                <DependencyImpactMap />

                {/* Bottom row: Rollout Timeline + Version Intelligence + Live Activity Feed */}
                <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
                    <RolloutTimeline />
                    <VersionIntelligence />
                    <LiveActivityFeed />
                </div>
            </div>
        </main>
    );
}
