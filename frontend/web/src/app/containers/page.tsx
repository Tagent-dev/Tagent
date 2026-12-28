"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="containers" noun="Container" statusLabel="State" showReady={false} detailLabel="Type · image · restarts" blurb="No containers found." />;
}
