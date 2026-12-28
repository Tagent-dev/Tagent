"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="nodepools"
            noun="Node pool"
            clusterScoped
            showReady
            detailLabel="Nodes · types · zones"
            blurb="No nodes found. Pools come from node labels set by EKS, GKE, AKS or Karpenter. Nodes without a pool label are grouped as “unlabeled”."
        />
    );
}
