"use client";

import { TabbedResources } from "@/components/resources/TabbedResources";

export default function Page() {
    return (
        <TabbedResources
            label="Gateway API"
            tabs={[
                { id: "gateways", label: "Gateways", props: { endpoint: "/api/v1/gateway/gateways", noun: "Gateway", showReady: false, detailLabel: "Class · listeners", blurb: "No Gateways found." } },
                { id: "httproutes", label: "HTTPRoutes", props: { endpoint: "/api/v1/gateway/httproutes", noun: "HTTPRoute", showReady: false, detailLabel: "Hosts · parent", blurb: "No HTTPRoutes found." } },
                { id: "grpcroutes", label: "GRPCRoutes", props: { endpoint: "/api/v1/gateway/grpcroutes", noun: "GRPCRoute", showReady: false, detailLabel: "Hosts · parent", blurb: "No GRPCRoutes found." } },
                { id: "tcproutes", label: "TCPRoutes", props: { endpoint: "/api/v1/gateway/tcproutes", noun: "TCPRoute", showReady: false, detailLabel: "Parent", blurb: "No TCPRoutes found." } },
            ]}
        />
    );
}
