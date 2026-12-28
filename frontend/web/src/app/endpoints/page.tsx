"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="endpoints" noun="Endpoint" showReady detailLabel="Ports" blurb="No Endpoints found." />;
}
