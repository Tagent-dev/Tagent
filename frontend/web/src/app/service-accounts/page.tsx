"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="serviceaccounts" noun="Service account" showReady={false} detailLabel="Token" blurb="No ServiceAccounts found." />;
}
