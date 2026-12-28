"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="namespaces"
            noun="Namespace"
            blurb="Namespaces group workloads in the cluster."
            showReady={false}
            detailLabel="Labels"
        />
    );
}
