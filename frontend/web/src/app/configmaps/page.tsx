"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="configmaps"
            noun="ConfigMap"
            blurb="ConfigMaps hold non-secret configuration. Values are never shown here."
            showReady={false}
            detailLabel="Keys"
        />
    );
}
