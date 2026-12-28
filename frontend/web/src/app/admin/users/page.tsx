"use client";

import { useCallback, useEffect, useState } from "react";
import { request, ApiError, approveUser, createUser, deleteUser, getUsers, regenerateAccessLink, type UserInfo } from "@/lib/api";
import { useSessionAccount } from "@/components/AuthGate";

const PERMISSIONS = ["view", "execute-remediation", "manage-integrations", "manage-autoscaling", "view-costs", "manage-alerts"];
const EMPTY_FORM = { name: "", email: "", phone: "", role: "Viewer", permissions: ["view"] };

export default function UserManagementPage() {
    const admin = useSessionAccount();
    const [users, setUsers] = useState<UserInfo[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    // Freshly issued link: shown once because the server stores only its hash.
    const [issued, setIssued] = useState<{ name: string; link: string } | null>(null);
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        try {
            const data = await getUsers();
            setUsers(data.users || []);
            setError("");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not load team members.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const linkFor = (path: string) => `${window.location.origin}${path}`;

    const notify = async (name: string, link: string) => {
        try {
            await request("/api/v1/notify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    channel: "email",
                    title: `Tagent Dashboard Access - ${admin?.company || "Your Organization"}`,
                    message: `Hi ${name},\n\nYou have been granted access to the Tagent AI Operations Dashboard.\n\nOpen this link once to set your password:\n${link}\n\nGranted by: ${admin?.name || "Administrator"}\n\nThis link works one time. Do not share it.\n\n— Tagent AI Operations Command`,
                    severity: "low",
                    link,
                }),
            });
        } catch { /* email is best-effort */ }
    };

    const handleCreate = async () => {
        setSaving(true);
        setError("");
        try {
            const res = await createUser({ name: form.name, email: form.email.trim(), phone: form.phone, role: form.role, permissions: form.permissions });
            const link = linkFor(res.access_link);
            setIssued({ name: res.user.name, link });
            setCopied(false);
            notify(res.user.name, link);
            setForm(EMPTY_FORM);
            setShowForm(false);
            await load();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not create user.");
        } finally {
            setSaving(false);
        }
    };

    const handleRegenerate = async (u: UserInfo) => {
        setError("");
        try {
            const res = await regenerateAccessLink(u.id);
            setIssued({ name: u.name, link: linkFor(res.access_link) });
            setCopied(false);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not create a new link.");
        }
    };

    const [approveRole, setApproveRole] = useState<Record<string, "Viewer" | "Operator" | "Manager">>({});

    const handleApprove = async (u: UserInfo) => {
        setError("");
        try {
            const res = await approveUser(u.id, approveRole[u.id] ?? "Viewer");
            setUsers(list => list.map(x => (x.id === u.id ? res.user : x)));
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not approve user.");
        }
    };

    const handleDelete = async (u: UserInfo) => {
        if (!window.confirm(`Remove ${u.name}? They will lose access immediately.`)) return;
        setError("");
        try {
            await deleteUser(u.id);
            setUsers(list => list.filter(x => x.id !== u.id));
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not delete user.");
        }
    };

    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
        } catch { /* clipboard blocked */ }
    };

    const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

    return (
        <div className="flex-1 overflow-y-auto bg-background p-6">
            <div className="mx-auto max-w-5xl space-y-4">
                {admin && (
                    <div className="flex items-center justify-between rounded-xl border border-border bg-white p-4 shadow-card">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-indigo-100 bg-indigo-50">
                                <span className="text-[14px] font-semibold text-indigo-700">{admin.name?.charAt(0)?.toUpperCase()}</span>
                            </div>
                            <div>
                                <p className="text-[14px] font-semibold text-slate-900">{admin.name}</p>
                                <p className="text-xs text-slate-500">{[admin.email, admin.role, admin.company].filter(Boolean).join(" · ")}</p>
                            </div>
                        </div>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Administrator</span>
                    </div>
                )}

                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="page-heading">Users</h2>
                        <p className="mt-0.5 text-xs text-slate-500">Create team members. Each gets a one-time link to set their password.</p>
                    </div>
                    <button onClick={() => { setShowForm(true); setError(""); }} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700">
                        + Create User
                    </button>
                </div>

                {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

                {issued && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4" role="status">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900">Access link for {issued.name}</p>
                                <p className="mt-0.5 text-xs text-slate-600">Copy it now. For security it is shown only once and works one time.</p>
                                <code className="mt-2 block break-all font-mono text-xs text-indigo-700">{issued.link}</code>
                            </div>
                            <div className="flex shrink-0 gap-2">
                                <button onClick={() => copy(issued.link)} className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50">{copied ? "Copied" : "Copy link"}</button>
                                <button onClick={() => setIssued(null)} aria-label="Dismiss" className="rounded-md px-2 py-1 text-xs text-slate-500 hover:text-slate-800">Done</button>
                            </div>
                        </div>
                    </div>
                )}

                {showForm && (
                    <div className="rounded-xl border border-border bg-white p-5 shadow-card">
                        <h3 className="mb-4 text-[14px] font-semibold text-slate-900">Create New User</h3>
                        <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                            <label className="block"><span className="mb-1 block text-xs text-slate-500">Full Name *</span>
                                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Team member name" className={inputCls} /></label>
                            <label className="block"><span className="mb-1 block text-xs text-slate-500">Email *</span>
                                <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="user@company.com" className={inputCls} /></label>
                            <label className="block"><span className="mb-1 block text-xs text-slate-500">Phone</span>
                                <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+91 98765 43210" className={inputCls} /></label>
                            <label className="block"><span className="mb-1 block text-xs text-slate-500">Role</span>
                                <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} className={inputCls}>
                                    <option value="Viewer">Viewer (read-only)</option>
                                    <option value="Operator">Operator (view + execute)</option>
                                    <option value="Manager">Manager (view + execute + configure)</option>
                                </select></label>
                        </div>
                        <fieldset className="mb-4">
                            <legend className="mb-1.5 block text-xs text-slate-500">Permissions</legend>
                            <div className="flex flex-wrap gap-3">
                                {PERMISSIONS.map(p => (
                                    <label key={p} className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-800">
                                        <input
                                            type="checkbox"
                                            checked={form.permissions.includes(p)}
                                            disabled={p === "view"}
                                            onChange={e => setForm(f => ({ ...f, permissions: e.target.checked ? [...f.permissions, p] : f.permissions.filter(x => x !== p) }))}
                                            className="h-3 w-3 rounded border-slate-300"
                                        />
                                        {p}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <div className="flex items-center gap-3">
                            <button onClick={handleCreate} disabled={!form.name || !form.email || saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40">
                                {saving ? "Creating..." : "Create User & Generate Link"}
                            </button>
                            <button onClick={() => setShowForm(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-600 hover:text-slate-900">Cancel</button>
                        </div>
                    </div>
                )}

                {users.some(u => u.pending) && (
                    <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4" aria-labelledby="pending-title">
                        <h3 id="pending-title" className="text-xs font-semibold text-slate-900">Waiting for approval ({users.filter(u => u.pending).length})</h3>
                        <p className="mb-3 mt-0.5 text-xs text-slate-600">These people signed up themselves. They can&apos;t sign in until you approve them. Pick the access they need.</p>
                        <ul className="space-y-2">
                            {users.filter(u => u.pending).map(u => (
                                <li key={u.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-white p-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-slate-900">{u.name}</p>
                                        <p className="text-xs text-slate-500">{[u.email, u.job_title, u.company].filter(Boolean).join(" · ")}</p>
                                    </div>
                                    <label className="flex items-center gap-1.5 text-xs text-slate-600">
                                        Access
                                        <select value={approveRole[u.id] || "Viewer"} onChange={e => setApproveRole(r => ({ ...r, [u.id]: e.target.value as "Viewer" | "Operator" | "Manager" }))}
                                            className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-900">
                                            <option value="Viewer">Viewer (read-only)</option>
                                            <option value="Operator">Operator</option>
                                            <option value="Manager">Manager</option>
                                        </select>
                                    </label>
                                    <button onClick={() => handleApprove(u)} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">Approve</button>
                                    <button onClick={() => handleDelete(u)} className="rounded-md border border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50">Reject</button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <div className="rounded-xl border border-border bg-white p-4 shadow-card">
                    <h3 className="mb-3 text-xs font-semibold text-slate-900">Team Members ({users.filter(u => !u.pending).length})</h3>
                    {loading ? (
                        <p className="py-8 text-center text-xs text-slate-500">Loading team members...</p>
                    ) : users.filter(u => !u.pending).length === 0 ? (
                        <p className="py-8 text-center text-xs text-slate-500">No team members yet. Click &quot;Create User&quot; to add your first team member.</p>
                    ) : (
                        <ul className="space-y-2">
                            {users.filter(u => !u.pending).map(u => (
                                <li key={u.id} className="flex items-center gap-3 rounded-lg border border-border bg-slate-50 p-3 transition-colors hover:border-slate-300">
                                    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-slate-100">
                                        <span className="text-xs font-bold text-slate-600">{u.name.charAt(0).toUpperCase()}</span>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-slate-900">{u.name}</p>
                                        <p className="text-xs text-slate-500">{[u.email, u.role, u.job_title].filter(Boolean).join(" · ")}</p>
                                    </div>
                                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${u.activated ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                                        {u.activated ? "Active" : "Invite pending"}
                                    </span>
                                    <span className="hidden shrink-0 font-mono text-xs text-slate-500 md:block">
                                        {u.last_login ? `Last login ${new Date(u.last_login).toLocaleString()}` : "Never signed in"}
                                    </span>
                                    {!u.activated && (
                                        <button onClick={() => handleRegenerate(u)} className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:border-slate-400 hover:text-slate-900">
                                            New link
                                        </button>
                                    )}
                                    <button onClick={() => handleDelete(u)} className="shrink-0 rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50">
                                        Delete
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
