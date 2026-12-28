"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="jobs"
            noun="Job"
            blurb="Jobs run pods to completion, such as migrations or batch tasks."
            showReady={true}
            detailLabel="Progress"
        />
    );
}
