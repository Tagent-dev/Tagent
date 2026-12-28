"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="persistentvolumeclaims" noun="Persistent volume claim" statusLabel="Phase" showReady={false} detailLabel="Size · class · volume" blurb="No PersistentVolumeClaims." />;
}
