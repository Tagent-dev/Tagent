"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="problempods" noun="Problem pod" statusLabel="Problem" showReady={false} detailLabel="Evidence" blurb="No pods are crash-looping, failing image pulls, stuck Pending or OOM-killed." />;
}
