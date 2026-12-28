"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="storageclasses" clusterScoped noun="Storage class" showReady={false} detailLabel="Provisioner · reclaim · expansion" blurb="No StorageClasses." />;
}
