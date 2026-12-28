import Image from "next/image";

// Doc: Tagent.md §25 High-Level Architecture, drawn as a left-to-right pipeline
// with a learning loop instead of a top-down box stack. Pure SVG on desktop so
// the logo and labels are exact; a stacked list on small screens.

const signals = ["Kubernetes events", "Prometheus metrics", "Logs", "Cloud resources"];
const agents = [
    { n: 1, focus: "Pods & events" },
    { n: 2, focus: "Logs & errors" },
    { n: 3, focus: "Resources & config" },
    { n: 4, focus: "Changes & dependencies" },
];
const decide = ["Analyze", "Correlate", "Decide", "Select fix"];
const rows = [145, 235, 325, 415]; // shared row centers for signals and agents
const HUB_Y = 280;

const columns = [
    { x: 102, n: "01", t: "Signals" },
    { x: 325, n: "02", t: "Orchestrate" },
    { x: 585, n: "03", t: "Investigate" },
    { x: 850, n: "04", t: "Decide" },
    { x: 1042, n: "05", t: "Act" },
];

export function ArchitectureFlow() {
    return (
        <>
            {/* Desktop: full diagram */}
            <div className="hidden rounded-3xl border border-border bg-white p-6 shadow-[0_30px_80px_-40px_rgba(79,70,229,0.35)] md:block">
                <svg viewBox="0 0 1120 560" className="h-auto w-full" role="img" aria-labelledby="arch-title arch-desc">
                    <title id="arch-title">Tagent architecture</title>
                    <desc id="arch-desc">
                        Signals flow into the Tagent orchestrator, which sends the incident to four investigation agents.
                        Their four reports go to the top-level agent, which analyzes, correlates, decides and selects a fix.
                        The fix runs with human approval or as auto-remediation, then is verified, resolved and documented.
                        The knowledge base feeds past fixes back into the next investigation.
                    </desc>
                    <defs>
                        <linearGradient id="arch-top" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#6366f1" />
                            <stop offset="1" stopColor="#8b5cf6" />
                        </linearGradient>
                        <radialGradient id="arch-glow" cx="0.5" cy="0.5" r="0.5">
                            <stop offset="0" stopColor="#e0e7ff" stopOpacity="0.9" />
                            <stop offset="1" stopColor="#e0e7ff" stopOpacity="0" />
                        </radialGradient>
                        <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M0 0 L10 5 L0 10 z" fill="#a5b4fc" />
                        </marker>
                        <marker id="arch-arrow-v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M0 0 L10 5 L0 10 z" fill="#c4b5fd" />
                        </marker>
                        <clipPath id="arch-logo-clip">
                            <rect x="295" y="212" width="60" height="60" rx="14" />
                        </clipPath>
                    </defs>

                    {/* Column headers */}
                    {columns.map(c => (
                        <g key={c.t}>
                            <text x={c.x} y="52" textAnchor="middle" fontSize="11" fill="#6366f1" fontFamily="JetBrains Mono, monospace">{c.n}</text>
                            <text x={c.x} y="72" textAnchor="middle" fontSize="14" fontWeight="600" fill="#0f172a">{c.t}</text>
                        </g>
                    ))}

                    {/* Connectors: signals → hub */}
                    {rows.map(y => (
                        <path key={`s${y}`} d={`M185 ${y} C212 ${y} 212 ${HUB_Y} 238 ${HUB_Y}`} fill="none" stroke="#c7d2fe" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow)" />
                    ))}
                    {/* hub → agents */}
                    {rows.map(y => (
                        <path key={`h${y}`} d={`M410 ${HUB_Y} C445 ${HUB_Y} 445 ${y} 478 ${y}`} fill="none" stroke="#a5b4fc" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow)" />
                    ))}
                    {/* agents → top-level */}
                    {rows.map(y => (
                        <path key={`a${y}`} d={`M690 ${y} C725 ${y} 725 ${HUB_Y} 758 ${HUB_Y}`} fill="none" stroke="#a5b4fc" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow)" />
                    ))}
                    <text x="725" y="118" textAnchor="middle" fontSize="11" fill="#94a3b8" fontFamily="JetBrains Mono, monospace">4 reports</text>
                    {/* top-level → outcomes */}
                    <path d="M940 280 C960 280 960 215 978 215" fill="none" stroke="#a5b4fc" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow)" />
                    <path d="M940 280 C960 280 960 315 978 315" fill="none" stroke="#c4b5fd" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow-v)" />
                    {/* outcomes → verification */}
                    <path d="M1105 215 C1114 215 1114 226 1114 240 L1114 462" fill="none" stroke="#a5b4fc" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow)" />
                    <path d="M1042 340 L1042 466" fill="none" stroke="#c4b5fd" strokeWidth="1.5" className="arch-flow" markerEnd="url(#arch-arrow-v)" />
                    {/* bottom chain, right to left */}
                    {[[960, 932], [800, 772], [620, 592]].map(([x1, x2]) => (
                        <path key={x1} d={`M${x1} 492 L${x2} 492`} fill="none" stroke="#cbd5e1" strokeWidth="1.5" markerEnd="url(#arch-arrow)" />
                    ))}
                    {/* learning loop: knowledge base → orchestrator */}
                    <path d="M440 492 L345 492 Q325 492 325 472 L325 374" fill="none" stroke="#8b5cf6" strokeWidth="1.5" strokeDasharray="5 5" markerEnd="url(#arch-arrow-v)" />
                    <text x="200" y="488" textAnchor="middle" fontSize="12" fontWeight="600" fill="#7c3aed">06 Learn</text>
                    <text x="200" y="506" textAnchor="middle" fontSize="11" fill="#64748b">past fixes guide</text>
                    <text x="200" y="521" textAnchor="middle" fontSize="11" fill="#64748b">the next investigation</text>

                    {/* Signals */}
                    {signals.map((s, i) => (
                        <g key={s}>
                            <rect x="20" y={rows[i] - 22} width="165" height="44" rx="22" fill="#f8fafc" stroke="#e2e8f0" />
                            <circle cx="42" cy={rows[i]} r="4" fill="#10b981" />
                            <text x="56" y={rows[i] + 4.5} fontSize="12.5" fill="#334155">{s}</text>
                        </g>
                    ))}

                    {/* Orchestrator hub with real logo */}
                    <circle cx="325" cy={HUB_Y} r="120" fill="url(#arch-glow)" />
                    <rect x="240" y="190" width="170" height="180" rx="22" fill="#ffffff" stroke="#c7d2fe" strokeWidth="1.5" />
                    <image href="/logo.png" x="295" y="212" width="60" height="60" clipPath="url(#arch-logo-clip)" preserveAspectRatio="xMidYMid slice" />
                    <text x="325" y="302" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">Tagent</text>
                    <text x="325" y="322" textAnchor="middle" fontSize="12.5" fill="#64748b">Orchestrator</text>
                    <rect x="268" y="334" width="114" height="20" rx="10" fill="#eef2ff" />
                    <text x="325" y="348" textAnchor="middle" fontSize="10.5" fill="#4f46e5" fontFamily="JetBrains Mono, monospace">4 parallel tasks</text>

                    {/* Four investigation agents */}
                    {agents.map((a, i) => {
                        const y = rows[i];
                        return (
                            <g key={a.n}>
                                <rect x="480" y={y - 33} width="210" height="66" rx="16" fill="#ffffff" stroke="#c7d2fe" />
                                <circle cx="510" cy={y} r="16" fill="#eef2ff" />
                                <text x="510" y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#4f46e5">{a.n}</text>
                                <text x="536" y={y - 3} fontSize="13.5" fontWeight="600" fill="#0f172a">Agent {a.n}</text>
                                <text x="536" y={y + 14} fontSize="11.5" fill="#64748b">{a.focus}</text>
                                {/* investigation document */}
                                <rect x="664" y={y - 11} width="15" height="20" rx="2.5" fill="#f8fafc" stroke="#a5b4fc" />
                                <path d={`M667.5 ${y - 5} h8 M667.5 ${y - 1} h8 M667.5 ${y + 3} h5`} stroke="#a5b4fc" strokeWidth="1.2" />
                            </g>
                        );
                    })}

                    {/* Top-level agent */}
                    <rect x="760" y="170" width="180" height="220" rx="22" fill="url(#arch-top)" />
                    <text x="850" y="207" textAnchor="middle" fontSize="15" fontWeight="700" fill="#ffffff">Top-Level Agent</text>
                    <text x="850" y="226" textAnchor="middle" fontSize="11" fill="#e0e7ff">compares all 4 reports</text>
                    {decide.map((d, i) => (
                        <g key={d}>
                            <rect x="778" y={248 + i * 32} width="144" height="24" rx="12" fill="#ffffff" fillOpacity="0.14" />
                            <circle cx="794" cy={260 + i * 32} r="5" fill="#ffffff" />
                            <text x="808" y={264.5 + i * 32} fontSize="12" fill="#ffffff">{d}</text>
                        </g>
                    ))}

                    {/* Outcomes */}
                    <rect x="980" y="190" width="125" height="50" rx="14" fill="#ffffff" stroke="#6366f1" strokeWidth="1.5" />
                    <text x="1042" y="211" textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#0f172a">Human approval</text>
                    <text x="1042" y="228" textAnchor="middle" fontSize="10.5" fill="#6366f1">default</text>
                    <rect x="980" y="290" width="125" height="50" rx="14" fill="#ffffff" stroke="#8b5cf6" strokeWidth="1.5" />
                    <text x="1042" y="311" textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#0f172a">Auto-remediation</text>
                    <text x="1042" y="328" textAnchor="middle" fontSize="10.5" fill="#7c3aed">Night Guardian</text>

                    {/* Resolution chain */}
                    {[
                        { x: 960, w: 145, t: "Verification" },
                        { x: 800, w: 130, t: "Resolution" },
                        { x: 620, w: 150, t: "Documentation" },
                        { x: 440, w: 150, t: "Knowledge base" },
                    ].map(p => (
                        <g key={p.t}>
                            <rect x={p.x} y="470" width={p.w} height="44" rx="22" fill={p.t === "Knowledge base" ? "#f5f3ff" : "#f8fafc"} stroke={p.t === "Knowledge base" ? "#c4b5fd" : "#e2e8f0"} />
                            <text x={p.x + p.w / 2} y="496.5" textAnchor="middle" fontSize="12.5" fontWeight="500" fill="#334155">{p.t}</text>
                        </g>
                    ))}
                </svg>
            </div>

            {/* Mobile: stacked steps */}
            <ol className="space-y-3 md:hidden">
                {[
                    { n: "01", t: "Signals", d: signals.join(" · ") },
                    { n: "02", t: "Tagent orchestrator", d: "Sends the incident to four agents in parallel.", logo: true },
                    { n: "03", t: "Four agents investigate", d: agents.map(a => a.focus).join(" · ") },
                    { n: "04", t: "Top-Level Agent decides", d: decide.join(" → ") },
                    { n: "05", t: "Act", d: "Human approval (default) or auto-remediation, then verify, resolve and document." },
                    { n: "06", t: "Learn", d: "The knowledge base guides the next investigation." },
                ].map(s => (
                    <li key={s.n} className="flex gap-3 rounded-xl border border-border bg-white p-4">
                        {s.logo ? (
                            <Image src="/logo.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-md" />
                        ) : (
                            <span className="font-mono text-xs text-indigo-600">{s.n}</span>
                        )}
                        <div>
                            <p className="text-[14px] font-semibold text-slate-900">{s.t}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{s.d}</p>
                        </div>
                    </li>
                ))}
            </ol>
        </>
    );
}
