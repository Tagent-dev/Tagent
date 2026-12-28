"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return (
        <ResourceTable
            kind="daemonsets"
            noun="DaemonSet"
            blurb="DaemonSets run one pod on every (or selected) node, such as log or metrics agents."
            showReady={true}
            detailLabel="Scheduling"
        />
    );
}
