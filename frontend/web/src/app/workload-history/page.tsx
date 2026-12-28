"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="history" noun="Revision" showReady detailLabel="Image" blurb="No deployment revisions found." />;
}
