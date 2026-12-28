"use client";

import { AutoscalingStatsRow } from "@/components/autoscaling/AutoscalingStatsRow";
import { LiveScalingOverview } from "@/components/autoscaling/LiveScalingOverview";
import { AICapacityInsights } from "@/components/autoscaling/AICapacityInsights";
import { PredictiveDemandForecasting } from "@/components/autoscaling/PredictiveDemandForecasting";
import { WorkloadElasticityMap } from "@/components/autoscaling/WorkloadElasticityMap";
import { CostPerformanceAnalysis } from "@/components/autoscaling/CostPerformanceAnalysis";
import { AutoscalingTimeline } from "@/components/autoscaling/AutoscalingTimeline";
import { ScalingAnomalyDetection } from "@/components/autoscaling/ScalingAnomalyDetection";
import { AIOptimizationRecommendations } from "@/components/autoscaling/AIOptimizationRecommendations";

export default function AutoscalingPage() {
    return (
        <div className="flex-1 overflow-y-auto wi-scrollbar bg-background">
            <style jsx global>{`
                .wi-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
                .wi-scrollbar::-webkit-scrollbar-track { background: #f8fafc; }
                .wi-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border: 2px solid #f8fafc; border-radius: 999px; }
                .wi-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
                @keyframes wi-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.45; } }
                @media (prefers-reduced-motion: reduce) { .wi-pulse { animation: none !important; } }
            `}</style>

            <main className="workspace-page">
                <div><h2 className="page-heading">Autoscaling</h2><p className="mt-1.5 text-sm text-slate-500">Monitor scaling activity, resource demand, and workload capacity.</p></div>
                <AutoscalingStatsRow />

                {/* Row 2: Live Scaling Overview + AI Capacity Insights */}
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-3">
                    <LiveScalingOverview />
                    <AICapacityInsights />
                </div>

                {/* Row 3: Predictive Demand + Workload Elasticity + Cost vs Performance */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    <PredictiveDemandForecasting />
                    <WorkloadElasticityMap />
                    <CostPerformanceAnalysis />
                </div>

                {/* Row 4: Timeline + Anomaly Detection + AI Recommendations */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                    <AutoscalingTimeline />
                    <ScalingAnomalyDetection />
                    <AIOptimizationRecommendations />
                </div>
            </main>
        </div>
    );
}
