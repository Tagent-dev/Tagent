"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="podsecurity" clusterScoped noun="Namespace" statusLabel="Enforcement" showReady={false} detailLabel="Warn / audit levels" blurb="No namespaces found." />;
}
