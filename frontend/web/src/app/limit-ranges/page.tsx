"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="limitranges" noun="Limit range" showReady={false} detailLabel="Defaults and limits" blurb="No LimitRanges set. They give containers default requests and limits." />;
}
