"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable endpoint="/api/v1/prometheus/targets" source="monitoring" noun="Scrape target" statusLabel="Health" showReady={false} detailLabel="URL · last scrape" blurb="Prometheus has no active scrape targets." />;
}
