"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="csidrivers" clusterScoped noun="CSI driver" showReady={false} detailLabel="Lifecycle modes" blurb="No CSI drivers installed." />;
}
