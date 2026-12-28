"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { getClusterSummary, getIncidents, getRiskSummary, getWorkloadCounts } from "@/lib/api";
import type { CountKey } from "./navConfig";

export type NavCounts = Partial<Record<CountKey, number>>;

const NavCountsContext = createContext<NavCounts>({});

// One shared poll for the sidebar and tab counts, all from real APIs. A key
// stays undefined when its API is unreachable, so the UI shows nothing
// instead of a fake 0.
export function NavCountsProvider({ children, intervalMs = 30000 }: { children: React.ReactNode; intervalMs?: number }) {
    const [counts, setCounts] = useState<NavCounts>({});

    useEffect(() => {
        let alive = true;
        async function load() {
            const [summary, incidents, risks, workloads] = await Promise.allSettled([
                getClusterSummary(),
                getIncidents(),
                getRiskSummary(),
                getWorkloadCounts(),
            ]);
            if (!alive) return;
            const next: NavCounts = {};
            if (summary.status === "fulfilled") {
                next.nodes = summary.value.total_nodes;
                next.pods = summary.value.total_pods;
                next.deployments = summary.value.total_deployments;
                next.services = summary.value.total_services;
            }
            if (incidents.status === "fulfilled") {
                next.incidents = (incidents.value.incidents || []).filter(i => i.status !== "resolved").length;
            }
            if (risks.status === "fulfilled") {
                next.risks = risks.value.total_services_at_risk;
            }
            if (workloads.status === "fulfilled") {
                // Only kinds the discovery service actually counted; missing ones stay undefined.
                Object.assign(next, workloads.value);
            }
            setCounts(next);
        }
        load();
        const id = setInterval(load, intervalMs);
        return () => { alive = false; clearInterval(id); };
    }, [intervalMs]);

    return <NavCountsContext.Provider value={counts}>{children}</NavCountsContext.Provider>;
}

export function useNavCounts(): NavCounts {
    return useContext(NavCountsContext);
}
