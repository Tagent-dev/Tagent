"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="persistentvolumes" clusterScoped noun="Persistent volume" statusLabel="Phase" showReady={false} detailLabel="Size · class · claim · reclaim" blurb="No PersistentVolumes." />;
}
