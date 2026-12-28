"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="cronjobs"
            noun="CronJob"
            blurb="CronJobs run Jobs on a schedule."
            showReady={false}
            detailLabel="Schedule"
        />
    );
}
