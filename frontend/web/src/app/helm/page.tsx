"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            endpoint="/api/v1/helm/releases"
            noun="Helm release"
            statusLabel="Release status"
            showReady={false}
            detailLabel="Revision"
            disabledTitle="Helm releases are turned off"
            blurb="No Helm releases found. Releases are read from the labels Helm puts on its release records. Release contents are never read."
        />
    );
}
