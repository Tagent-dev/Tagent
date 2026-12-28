"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="replicasets"
            noun="ReplicaSet"
            blurb="ReplicaSets are created by Deployments to keep pods running."
            showReady={true}
            detailLabel="Owner"
        />
    );
}
