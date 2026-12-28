import { Cloud } from "lucide-react";
import { cn } from "@/lib/utils";

// Official brand marks bundled in /public/ai-logos (MIT, @lobehub/icons).
// Presentation only: provider IDs, names and status all come from the API.
const LOGOS = new Set([
    "openai", "anthropic", "google", "xai", "mistral", "deepseek", "cohere", "ai21", "groq", "together",
    "ollama", "vllm", "bedrock", "azure-foundry", "vertex", "watsonx", "alibaba-model-studio",
    "aws", "azure", "gcp", "nvidia",
]);

// Monochrome marks (drawn in currentColor) get a dark tile so they stay legible.
const MONO = new Set(["openai", "anthropic", "xai", "ai21", "groq", "ollama", "watsonx"]);

export function ProviderLogo({ id, name, size = 40, className }: { id: string; name: string; size?: number; className?: string }) {
    const known = LOGOS.has(id);
    const mono = MONO.has(id);
    return <span
        className={cn("flex shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
            mono ? "bg-slate-900 ring-slate-900/10" : "bg-white ring-slate-200", className)}
        style={{ width: size, height: size }}
    >
        {known
            // Plain <img>: tiny local SVGs, no optimization needed, and mono marks
            // are inverted to white on the dark tile.
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={`/ai-logos/${id}.svg`} alt={`${name} logo`} width={size * 0.55} height={size * 0.55}
                className={cn("object-contain", mono && "invert")} />
            : <Cloud className="text-slate-400" style={{ width: size * 0.45, height: size * 0.45 }} aria-label={`${name}`} />}
    </span>;
}
