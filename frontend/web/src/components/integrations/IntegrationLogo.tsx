import Image from "next/image";
import { Plug } from "lucide-react";

// Presentation-only asset lookup. Provider names/status/capabilities come from
// the API; this map only selects a bundled image for a provider ID.
const logos: Record<string, string> = {
    slack: "/slack logo.png", teams: "/ms team logo.png", email: "/email logo.jpg",
    pagerduty: "/pagerduty logo.png", opsgenie: "/opsgenie logo.jpg", twilio: "/twilio logo.png",
    webhooks: "/Webhooks logo.png", jira: "/Jira logo.jpg", github: "/github logo.png", gitlab: "/GitLab logo.jpg",
};

export function IntegrationLogo({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
    const src = logos[id];
    return <span className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white" style={{ width: size, height: size }}>{src ? <Image src={encodeURI(src)} alt={`${name} logo`} fill sizes={`${size}px`} className="object-contain p-1.5" /> : <Plug className="h-4 w-4 text-slate-400" />}</span>;
}
