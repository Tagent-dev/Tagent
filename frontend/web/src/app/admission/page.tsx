"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="admissionwebhooks" clusterScoped noun="Admission webhook" statusLabel="Type" showReady={false} detailLabel="Webhooks" blurb="No admission webhooks are registered." />;
}
