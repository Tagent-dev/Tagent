"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="pdbs" noun="Pod disruption budget" showReady detailLabel="Rule" blurb="No PodDisruptionBudgets. They keep a minimum number of pods running during node drains." />;
}
