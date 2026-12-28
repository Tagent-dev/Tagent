"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ApiError, getAuthStatus, login, setupAdmin, signup, type AuthSession } from "@/lib/api";
import { getSessionToken, saveSession } from "@/lib/session";
import { X } from "lucide-react";
import { getPlatformMode } from "@/lib/platform-mode";
import { Landing } from "@/components/landing/Landing";

// ─── Entry page ──────────────────────────────────────────────────────────────
// Long-form landing page (components/landing). Sign in, create account and
// access link open in a centered dialog.

type Tab = "create" | "signin" | "link";

export default function SetupPage() {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<Tab>("create");
    const [step, setStep] = useState(1);
    const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", role: "", clusterName: "", password: "", confirm: "" });
    const [saving, setSaving] = useState(false);
    const [signinEmail, setSigninEmail] = useState("");
    const [signinPassword, setSigninPassword] = useState("");
    const [join, setJoin] = useState({ name: "", email: "", company: "", jobTitle: "", password: "", confirm: "" });
    const [joined, setJoined] = useState(false);
    const [linkValue, setLinkValue] = useState("");
    const [error, setError] = useState("");
    // null = still checking, true = admin exists, false = first run
    const [adminExists, setAdminExists] = useState<boolean | null>(null);
    const [serviceDown, setServiceDown] = useState(false);

    useEffect(() => {
        // Already signed in: skip straight to the dashboard.
        if (getPlatformMode() === "demo" || getSessionToken()) {
            router.replace("/");
            return;
        }
        getAuthStatus()
            .then(s => {
                setAdminExists(s.setup_complete);
                setServiceDown(false);
                if (s.setup_complete) setTab("signin");
            })
            .catch(() => {
                setServiceDown(true);
                setAdminExists(null);
            });
    }, [router]);

    const openDialog = (t: Tab) => {
        setTab(t);
        setError("");
        setOpen(true);
    };
    const switchTab = (t: Tab) => { setTab(t); setError(""); };

    const enter = (s: AuthSession) => {
        saveSession(s.token, s.expires_in, s.account);
        router.replace("/");
    };

    const describe = (err: unknown) => {
        if (err instanceof ApiError) {
            if (err.status === 403 && /approval/i.test(err.message)) {
                return "Your account is waiting for admin approval. Ask your admin to approve it in Settings → Users.";
            }
            if (err.status === 0 || err.status === 502 || err.status === 503) {
                return "Login service is unavailable. Make sure the API Gateway and MongoDB are running.";
            }
            return err.message;
        }
        return "Something went wrong. Please try again.";
    };

    const passwordIssue = form.password && form.password.length < 10
        ? "Use at least 10 characters."
        : form.confirm && form.password !== form.confirm
            ? "Passwords do not match."
            : "";

    const handleSubmit = async () => {
        setError("");
        setSaving(true);
        try {
            const s = await setupAdmin({
                name: form.name, email: form.email.trim(), phone: form.phone,
                company: form.company, role: form.role, cluster_name: form.clusterName,
                password: form.password,
            });
            enter(s);
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                setAdminExists(true);
                setTab("signin");
                setSigninEmail(form.email.trim());
            }
            setError(describe(err));
        } finally {
            setSaving(false);
        }
    };

    const joinIssue = join.password && join.password.length < 10
        ? "Use at least 10 characters."
        : join.confirm && join.password !== join.confirm ? "Passwords do not match." : "";
    const joinValid = join.name && join.email && join.company && join.jobTitle && join.password.length >= 10 && join.password === join.confirm;

    const handleSignup = async () => {
        setError("");
        setSaving(true);
        try {
            await signup({ name: join.name, email: join.email.trim(), company: join.company, job_title: join.jobTitle, password: join.password });
            setJoined(true);
            setSigninEmail(join.email.trim());
        } catch (err) {
            setError(describe(err));
        } finally {
            setSaving(false);
        }
    };

    const handleSignIn = async () => {
        setError("");
        setSaving(true);
        try {
            enter(await login(signinEmail.trim(), signinPassword));
        } catch (err) {
            setError(describe(err));
        } finally {
            setSaving(false);
        }
    };

    const handleLink = () => {
        setError("");
        const v = linkValue.trim();
        const token = v.split("/access/").pop()?.split(/[?#/]/)[0] || v;
        if (!token) { setError("Paste your access link or token."); return; }
        router.push(`/access/${encodeURIComponent(token)}`);
    };

    const isValid = form.name && form.email && form.company && form.role
        && form.password.length >= 10 && form.password === form.confirm;
    const tabs = ([
        ["create", "Create account"],
        ["signin", "Sign in"],
        ["link", "Access link"],
    ] as [Tab, string][]);
    const firstRun = adminExists !== true;

    return (
        <>
            <Landing firstRun={firstRun} serviceDown={serviceDown} onStart={openDialog} />

            {open && (
                <AuthDialog onClose={() => setOpen(false)}>
                    {serviceDown && (
                        <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            Login service is not reachable. Start the API Gateway with MongoDB (MONGODB_URI and JWT_SECRET) to sign in.
                        </div>
                    )}
                    <div role="tablist" className={`mb-6 grid gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                        {tabs.map(([id, label]) => (
                            <button
                                key={id}
                                role="tab"
                                aria-selected={tab === id}
                                onClick={() => switchTab(id)}
                                className={`rounded-md px-2 py-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring ${tab === id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {/* Admin exists: anyone can register, but the account stays pending
                        (and read-only) until the admin approves it in Settings → Users. */}
                    {tab === "create" && adminExists === true && (joined ? (
                        <div className="text-center">
                            <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                            </span>
                            <h2 id="auth-title" className="text-[18px] font-bold text-slate-950">Account created</h2>
                            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">Your admin needs to approve it before you can sign in. You&apos;ll use <span className="font-medium text-slate-800">{join.email.trim()}</span> and the password you just set.</p>
                            <PrimaryButton onClick={() => { setJoined(false); switchTab("signin"); }}>Go to sign in →</PrimaryButton>
                        </div>
                    ) : (
                        <>
                            <h2 id="auth-title" className="mb-1 text-[18px] font-bold text-slate-950">Create your account</h2>
                            <p className="mb-5 text-xs text-slate-500">Your admin approves new accounts before they can sign in.</p>
                            <div className="space-y-4">
                                <Field label="Full Name *" placeholder="e.g., Priya Sharma" autoComplete="name" value={join.name} onChange={v => setJoin(j => ({ ...j, name: v }))} />
                                <Field label="Email Address *" placeholder="you@yourcompany.com" type="email" autoComplete="email" value={join.email} onChange={v => setJoin(j => ({ ...j, email: v }))} />
                                <div className="grid grid-cols-2 gap-3">
                                    <label className="block">
                                        <span className="mb-1.5 block text-xs font-medium text-slate-500">Your Role *</span>
                                        <select value={join.jobTitle} onChange={e => setJoin(j => ({ ...j, jobTitle: e.target.value }))}
                                            className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                                            <option value="">Select…</option>
                                            <option>SRE Engineer</option>
                                            <option>DevOps Engineer</option>
                                            <option>Platform Engineer</option>
                                            <option>Software Engineer</option>
                                            <option>Engineering Manager</option>
                                            <option>Other</option>
                                        </select>
                                    </label>
                                    <Field label="Company *" placeholder="Your company" autoComplete="organization" value={join.company} onChange={v => setJoin(j => ({ ...j, company: v }))} />
                                </div>
                                <Field label="Password * (at least 10 characters)" placeholder="Create a password" type="password" autoComplete="new-password" value={join.password} onChange={v => setJoin(j => ({ ...j, password: v }))} />
                                <Field label="Confirm Password *" placeholder="Repeat the password" type="password" autoComplete="new-password" value={join.confirm} onChange={v => setJoin(j => ({ ...j, confirm: v }))} onEnter={() => { if (joinValid && !saving) handleSignup(); }} />
                                {joinIssue && <p className="text-xs text-amber-700">{joinIssue}</p>}
                            </div>
                            <ErrorText text={error} />
                            <PrimaryButton onClick={handleSignup} disabled={!joinValid || saving}>{saving ? "Creating account…" : "Create account →"}</PrimaryButton>
                            <p className="mt-4 text-center text-xs text-slate-500">
                                Have an invite link?{" "}
                                <button className="font-medium text-indigo-600 hover:text-indigo-700" onClick={() => switchTab("link")}>Use your access link</button>
                            </p>
                        </>
                    ))}

                    {tab === "create" && adminExists !== true && (
                        <>
                            <div className="mb-5 flex items-center gap-2">
                                {[1, 2].map(s => (
                                    <div key={s} className={`h-1 flex-1 rounded-full ${step >= s ? "bg-indigo-600" : "bg-slate-200"}`} />
                                ))}
                            </div>

                            {step === 1 && (
                                <>
                                    <h2 id="auth-title" className="mb-1 text-[18px] font-bold text-slate-950">Create the admin account</h2>
                                    <p className="mb-5 text-xs text-slate-500">First time here? Set up the administrator who manages access to this platform.</p>
                                    <div className="space-y-4">
                                        <Field label="Full Name *" placeholder="e.g., Arjun Patel" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
                                        <Field label="Email Address *" placeholder="admin@yourcompany.com" type="email" value={form.email} onChange={v => setForm(f => ({ ...f, email: v }))} />
                                        <Field label="Phone Number" placeholder="+91 98765 43210" value={form.phone} onChange={v => setForm(f => ({ ...f, phone: v }))} />
                                        <Field label="Company / Organization *" placeholder="Your Company Name" value={form.company} onChange={v => setForm(f => ({ ...f, company: v }))} />
                                    </div>
                                    <PrimaryButton onClick={() => setStep(2)} disabled={!form.name || !form.email || !form.company}>Continue →</PrimaryButton>
                                </>
                            )}

                            {step === 2 && (
                                <>
                                    <h2 id="auth-title" className="mb-1 text-[18px] font-bold text-slate-950">Your role and password</h2>
                                    <p className="mb-5 text-xs text-slate-500">Tell us your role and the cluster you are monitoring, then set a password.</p>
                                    <div className="space-y-4">
                                        <label className="block">
                                            <span className="mb-1.5 block text-xs font-medium text-slate-500">Your Role *</span>
                                            <select
                                                value={form.role}
                                                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                                                className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                                            >
                                                <option value="">Select your role...</option>
                                                <option value="SRE Engineer">SRE Engineer</option>
                                                <option value="DevOps Engineer">DevOps Engineer</option>
                                                <option value="Platform Engineer">Platform Engineer</option>
                                                <option value="Engineering Manager">Engineering Manager</option>
                                                <option value="CTO">CTO</option>
                                                <option value="VP Engineering">VP Engineering</option>
                                                <option value="Other">Other</option>
                                            </select>
                                        </label>
                                        <Field label="Cluster Name (optional)" placeholder="e.g., prod-cluster-01" value={form.clusterName} onChange={v => setForm(f => ({ ...f, clusterName: v }))} />
                                        <Field label="Password * (at least 10 characters)" placeholder="Create a password" type="password" autoComplete="new-password" value={form.password} onChange={v => setForm(f => ({ ...f, password: v }))} />
                                        <Field label="Confirm Password *" placeholder="Repeat the password" type="password" autoComplete="new-password" value={form.confirm} onChange={v => setForm(f => ({ ...f, confirm: v }))} onEnter={() => { if (isValid && !saving) handleSubmit(); }} />
                                        {passwordIssue && <p className="text-xs text-amber-700">{passwordIssue}</p>}
                                    </div>
                                    <ErrorText text={error} />
                                    <div className="mt-6 flex items-center gap-3">
                                        <button onClick={() => setStep(1)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900">
                                            ← Back
                                        </button>
                                        <button
                                            onClick={handleSubmit}
                                            disabled={!isValid || saving}
                                            className="flex-1 rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40"
                                        >
                                            {saving ? "Setting up..." : "Complete setup and enter dashboard"}
                                        </button>
                                    </div>
                                </>
                            )}
                        </>
                    )}

                    {tab === "signin" && (
                        <>
                            <h2 id="auth-title" className="mb-1 text-[18px] font-bold text-slate-950">Welcome back</h2>
                            <p className="mb-5 text-xs text-slate-500">Sign in with your admin or team account.</p>
                            <div className="space-y-4">
                                <Field label="Email Address" placeholder="you@yourcompany.com" type="email" autoComplete="username" value={signinEmail} onChange={setSigninEmail} />
                                <Field label="Password" placeholder="Your password" type="password" autoComplete="current-password" value={signinPassword} onChange={setSigninPassword} onEnter={() => { if (signinEmail && signinPassword && !saving) handleSignIn(); }} />
                            </div>
                            <ErrorText text={error} />
                            <PrimaryButton onClick={handleSignIn} disabled={!signinEmail || !signinPassword || saving}>{saving ? "Signing in..." : "Sign in →"}</PrimaryButton>
                            <p className="mt-4 text-center text-xs text-slate-500">
                                {adminExists === true ? (
                                    <>New here?{" "}<button className="font-medium text-indigo-600 hover:text-indigo-700" onClick={() => switchTab("create")}>Create an account</button></>
                                ) : (
                                    <>New here?{" "}
                                        <button className="font-medium text-indigo-600 hover:text-indigo-700" onClick={() => switchTab("create")}>Create the admin account</button>
                                    </>
                                )}
                            </p>
                        </>
                    )}

                    {tab === "link" && (
                        <>
                            <h2 id="auth-title" className="mb-1 text-[18px] font-bold text-slate-950">Open your access link</h2>
                            <p className="mb-5 text-xs text-slate-500">Team members get a one-time link from their admin. Paste it here, or open it in your browser.</p>
                            <Field label="Access link or token" placeholder="https://tagent.company.com/access/abc123" value={linkValue} onChange={setLinkValue} onEnter={handleLink} />
                            <ErrorText text={error} />
                            <PrimaryButton onClick={handleLink} disabled={!linkValue}>Verify and enter →</PrimaryButton>
                        </>
                    )}
                </AuthDialog>
            )}
        </>
    );
}

function AuthDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    // The parent passes a new onClose function on every render. Keep the latest one in a
    // ref so the effect below runs once, when the dialog opens. If it depended on onClose,
    // it would re-run on every keystroke and move focus back to the first field.
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; });

    useEffect(() => {
        const prev = document.activeElement as HTMLElement | null;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
        document.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        (ref.current?.querySelector<HTMLElement>("input") ?? ref.current?.querySelector<HTMLElement>("button[role='tab']"))?.focus();
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = "";
            prev?.focus();
        };
    }, []);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm motion-safe:animate-[fadeIn_150ms_ease-out]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="auth-title" className="relative my-auto w-full max-w-[440px] rounded-2xl border border-border bg-white p-6 shadow-2xl">
                <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
                    <X className="h-4 w-4" />
                </button>
                <div className="mb-5 flex items-center gap-2">
                    <Image src="/logo.png" alt="" width={24} height={24} className="rounded-md" />
                    <span className="text-xs font-semibold text-slate-900">Tagent</span>
                </div>
                {children}
            </div>
        </div>
    );
}

function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className="mt-6 w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
            {children}
        </button>
    );
}

function ErrorText({ text }: { text: string }) {
    if (!text) return null;
    return <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{text}</p>;
}

function Field({ label, placeholder, type = "text", value, onChange, onEnter, autoComplete }: {
    label: string; placeholder: string; type?: string; value: string; onChange: (v: string) => void; onEnter?: () => void; autoComplete?: string;
}) {
    return (
        <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-500">{label}</span>
            <input
                type={type}
                autoComplete={autoComplete}
                placeholder={placeholder}
                value={value}
                onChange={e => onChange(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && onEnter) onEnter(); }}
                className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
        </label>
    );
}
