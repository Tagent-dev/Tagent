"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="ingresses"
            noun="Ingress"
            blurb="Ingresses route external HTTP traffic to services."
            showReady={false}
            detailLabel="Hosts"
        />
    );
}
