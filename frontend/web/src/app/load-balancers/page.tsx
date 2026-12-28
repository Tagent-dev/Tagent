"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="loadbalancers" noun="Load balancer" showReady={false} detailLabel="Address · ports" blurb="No Services of type LoadBalancer." />;
}
