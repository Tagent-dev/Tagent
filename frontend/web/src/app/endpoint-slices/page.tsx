"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="endpointslices" noun="Endpoint slice" showReady detailLabel="Address type · service" blurb="No EndpointSlices found." />;
}
