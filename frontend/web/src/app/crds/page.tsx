"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable endpoint="/api/v1/cluster/crds" clusterScoped noun="Custom resource" statusLabel="Scope" showReady={false} detailLabel="Version · kind" blurb="No custom resource definitions are installed." />;
}
