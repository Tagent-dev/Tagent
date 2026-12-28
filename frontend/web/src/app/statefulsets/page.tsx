"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="statefulsets"
            noun="StatefulSet"
            blurb="StatefulSets run stateful apps such as databases with stable identities."
            showReady={true}
            detailLabel="Details"
        />
    );
}
