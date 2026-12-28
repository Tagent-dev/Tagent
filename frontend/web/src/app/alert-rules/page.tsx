"use client";

import { TabbedResources } from "@/components/resources/TabbedResources";

export default function Page() {
    return (
        <TabbedResources
            label="Alerts"
            tabs={[
                {
                    id: "active", label: "Active alerts",
                    props: {
                        endpoint: "/api/v1/prometheus/alerts", source: "monitoring", noun: "Alert", statusLabel: "State", showReady: false,
                        detailLabel: "Severity · summary", blurb: "No alerts are firing or pending right now.",
                    },
                },
                {
                    id: "rules", label: "Rules",
                    props: {
                        endpoint: "/api/v1/prometheus/rules", source: "monitoring", noun: "Rule", statusLabel: "State", showReady: false,
                        detailLabel: "Severity · query", blurb: "Prometheus has no alerting or recording rules loaded.",
                    },
                },
            ]}
        />
    );
}
