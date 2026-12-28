"use client";

import { TabbedResources } from "@/components/resources/TabbedResources";
import { RbacAnalyzer } from "@/components/resources/RbacAnalyzer";

export default function Page() {
    return (
        <TabbedResources
            label="RBAC"
            tabs={[
                { id: "roles", label: "Roles", props: { kind: "roles", noun: "Role", statusLabel: "Risk", showReady: false, detailLabel: "Rules", blurb: "No Roles found." } },
                { id: "rolebindings", label: "RoleBindings", props: { kind: "rolebindings", noun: "RoleBinding", statusLabel: "Role kind", showReady: false, detailLabel: "Role → subjects", blurb: "No RoleBindings found." } },
                { id: "clusterroles", label: "ClusterRoles", props: { kind: "clusterroles", clusterScoped: true, noun: "ClusterRole", statusLabel: "Risk", showReady: false, detailLabel: "Rules", blurb: "No custom ClusterRoles (built-in system: roles are hidden)." } },
                { id: "clusterrolebindings", label: "ClusterRoleBindings", props: { kind: "clusterrolebindings", clusterScoped: true, noun: "ClusterRoleBinding", statusLabel: "Role", showReady: false, detailLabel: "Role → subjects", blurb: "No custom ClusterRoleBindings (built-in system: bindings are hidden)." } },
                { id: "analyzer", label: "Analyzer", content: <RbacAnalyzer /> },

            ]}
        />
    );
}
