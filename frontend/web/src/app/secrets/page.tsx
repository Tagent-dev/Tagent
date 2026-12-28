"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            endpoint="/api/v1/secrets"
            noun="Secret"
            statusLabel="Type"
            showReady={false}
            detailLabel="Type · keys"
            disabledTitle="Secrets are turned off"
            blurb="No Secrets in this cluster. Only names, types and key counts are shown. Values are never read."
        />
    );
}
