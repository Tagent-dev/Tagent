"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="resourcequotas" noun="Resource quota" showReady={false} detailLabel="Used / hard" blurb="No ResourceQuotas set. Quotas cap CPU, memory and object counts per namespace." />;
}
