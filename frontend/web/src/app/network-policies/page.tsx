"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="networkpolicies"
            noun="NetworkPolicy"
            blurb="NetworkPolicies control which pods can talk to each other."
            showReady={false}
            detailLabel="Policy types"
        />
    );
}
