"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="events" noun="Event" statusLabel="Type" showReady={false} detailLabel="Reason / message" blurb="Kubernetes events from every namespace, newest first." />;
}
