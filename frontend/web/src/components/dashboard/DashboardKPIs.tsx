"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Network } from "lucide-react";

interface Props {
    healthScore: number | null; activeIncidents: number | null; criticalCount: number; warningCount: number;
    services: number | null; recovered: number | null;
}
export function DashboardKPIs(props: Props) {
    return <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        <Link href="/cluster-health" className="overview-kpi">
            <p>Cluster health</p><strong>{props.healthScore ?? "—"}<small> / 100</small></strong>
            <span>{props.healthScore === null ? "Awaiting discovery" : props.healthScore >= 90 ? "Healthy cluster" : "Needs attention"}</span>
            {props.healthScore !== null && <div className="absolute right-3.5 top-4 h-11 w-11">
                <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90" aria-hidden><circle cx="22" cy="22" r="18" stroke="#e4f4ef" strokeWidth="4" fill="none" /><circle cx="22" cy="22" r="18" stroke={props.healthScore >= 90 ? "#1bb58b" : "#e5a122"} strokeWidth="4" fill="none" pathLength="100" strokeDasharray={props.healthScore + " 100"} strokeLinecap="round" /></svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-medium text-emerald-700">{props.healthScore}%</span>
            </div>}
        </Link>
        <Link href="/incidents" className="overview-kpi"><p>Active incidents</p><strong>{props.activeIncidents ?? "—"}</strong><span>{props.activeIncidents === null ? "Monitoring unavailable" : props.criticalCount + " critical · " + props.warningCount + " high / medium"}</span><AlertTriangle className="absolute right-4 top-4 h-4 w-4 text-amber-600" /></Link>
        <Link href="/services" className="overview-kpi"><p>Services discovered</p><strong>{props.services ?? "—"}</strong><span>Kubernetes service inventory</span><Network className="absolute right-4 top-4 h-4 w-4 text-slate-500" /></Link>
        <Link href="/remediation" className="overview-kpi"><p>Successful remediations</p><strong>{props.recovered ?? "—"}</strong><span>Completed live actions</span><CheckCircle2 className="absolute right-4 top-4 h-4 w-4 text-emerald-600" /></Link>
    </div>;
}
