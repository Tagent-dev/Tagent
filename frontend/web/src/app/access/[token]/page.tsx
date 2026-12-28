"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { activateAccount, ApiError, verifyUserToken } from "@/lib/api";
import { saveSession } from "@/lib/session";

// ─── Team access link ────────────────────────────────────────────────────────
// The admin creates a team member and shares /access/<token>. The member opens
// it once, sets a password, and from then on signs in with email + password.
// The token is single-use and stored only as a hash on the server.

type Status = "loading" | "valid" | "invalid" | "unavailable";

export default function AccessPage() {
    const params = useParams();
    const router = useRouter();
    const token = params.token as string;
    const [status, setStatus] = useState<Status>("loading");
    const [info, setInfo] = useState<{ name: string; email: string; role: string; company: string } | null>(null);
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        verifyUserToken(token)
            .then(res => {
                if (!res.valid) { setStatus("invalid"); return; }
                setInfo({ name: res.user.name, email: res.user.email, role: res.user.role, company: res.company });
                setStatus("valid");
            })
            .catch(err => {
                setStatus(err instanceof ApiError && err.status === 404 ? "invalid" : "unavailable");
            });
    }, [token]);

    const issue = password && password.length < 10
        ? "Use at least 10 characters."
        : confirm && password !== confirm ? "Passwords do not match." : "";
    const canSubmit = password.length >= 10 && password === confirm && !saving;

    const activate = async () => {
        if (!canSubmit) return;
        setError("");
        setSaving(true);
        try {
            const s = await activateAccount(token, password);
            saveSession(s.token, s.expires_in, s.account);
            router.replace("/");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not activate your account. Please try again.");
            setSaving(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] p-4">
            <div className="w-full max-w-[420px]">
                <div className="mb-6 flex items-center justify-center gap-3">
                    <Image src="/logo.png" alt="Tagent" width={40} height={40} priority className="rounded-xl" />
                    <div>
                        <h1 className="text-xl font-bold text-slate-950">Tagent</h1>
                        <p className="text-xs text-slate-500">AI Operations Command</p>
                    </div>
                </div>

                <div className="rounded-xl border border-border bg-white p-6 shadow-elevated">
                    {status === "loading" && (
                        <div className="py-4 text-center" role="status">
                            <p className="text-[14px] font-semibold text-slate-900">Verifying access...</p>
                            <p className="mt-1 text-xs text-slate-500">Checking your access link</p>
                        </div>
                    )}

                    {status === "valid" && info && (
                        <>
                            <h2 className="text-[18px] font-bold text-slate-950">Welcome, {info.name}</h2>
                            <p className="mt-1 text-xs text-slate-500">Set a password to activate your account. You will use it with your email to sign in.</p>
                            <dl className="mt-4 space-y-1 rounded-lg border border-border bg-slate-50 p-3 text-xs">
                                <div className="flex justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="truncate font-medium text-slate-800">{info.email}</dd></div>
                                <div className="flex justify-between gap-3"><dt className="text-slate-500">Role</dt><dd className="font-medium text-slate-800">{info.role}</dd></div>
                                {info.company && <div className="flex justify-between gap-3"><dt className="text-slate-500">Company</dt><dd className="truncate font-medium text-slate-800">{info.company}</dd></div>}
                            </dl>
                            <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); activate(); }}>
                                <input type="email" autoComplete="username" value={info.email} readOnly hidden />
                                <PasswordField label="Password (at least 10 characters)" value={password} onChange={setPassword} />
                                <PasswordField label="Confirm Password" value={confirm} onChange={setConfirm} />
                                {issue && <p className="text-xs text-amber-700">{issue}</p>}
                                {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
                                <button type="submit" disabled={!canSubmit} className="w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40">
                                    {saving ? "Activating..." : "Activate and enter dashboard"}
                                </button>
                            </form>
                        </>
                    )}

                    {status === "invalid" && (
                        <div className="py-2 text-center">
                            <p className="text-[14px] font-semibold text-red-700">This access link is invalid or already used</p>
                            <p className="mt-1 text-xs text-slate-500">If you already set a password, sign in with your email. Otherwise ask your admin for a new link.</p>
                            <Link href="/setup" className="mt-4 inline-block text-xs font-medium text-indigo-600 hover:text-indigo-700">Go to sign in →</Link>
                        </div>
                    )}

                    {status === "unavailable" && (
                        <div className="py-2 text-center" role="status">
                            <p className="text-[14px] font-semibold text-slate-800">Login service is unavailable</p>
                            <p className="mt-1 text-xs text-slate-500">The API Gateway or MongoDB is not reachable. Try again in a moment.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function PasswordField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
    return (
        <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-500">{label}</span>
            <input
                type="password"
                autoComplete="new-password"
                value={value}
                onChange={e => onChange(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
        </label>
    );
}
