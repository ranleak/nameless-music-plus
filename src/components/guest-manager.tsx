"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clipboard, Copy, KeyRound, Pause, Play, Plus, RefreshCw, ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import type { GuestCredential } from "@/lib/types";
import { apiFetch, responseError } from "@/lib/client-api";
import { relativeDate, cx } from "@/lib/utils";
import { toast } from "./toast-region";

export function GuestManager() {
  const [guests, setGuests] = useState<GuestCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [expiresDays, setExpiresDays] = useState(30);
  const [created, setCreated] = useState<GuestCredential | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<GuestCredential | null>(null);
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/api/guests");
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as { guests: GuestCredential[] };
      setGuests(data.guests);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not load guests", "error");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const generatePassword = () => {
    const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const values = crypto.getRandomValues(new Uint32Array(18));
    setPassword(`nm-${[...values].map((value) => alphabet[value % alphabet.length]).join("")}`);
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await apiFetch("/api/guests", { method: "POST", body: JSON.stringify({ username, password: password || undefined, expiresDays }) });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as { guest: GuestCredential };
      setGuests((current) => [data.guest, ...current]);
      setCreated(data.guest);
      setUsername(""); setPassword("");
      toast("Guest credentials created.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create guest", "error");
    } finally { setBusy(false); }
  };

  const copy = async (value: string, key: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };

  const toggle = async (guest: GuestCredential) => {
    const response = await apiFetch(`/api/guests/${guest.id}`, { method: "PATCH", body: JSON.stringify({ active: !guest.active }) });
    if (!response.ok) { toast(await responseError(response), "error"); return; }
    const data = (await response.json()) as { guest: GuestCredential };
    setGuests((current) => current.map((item) => item.id === guest.id ? data.guest : item));
    toast(data.guest.active ? "Guest access resumed." : "Guest access suspended. Existing sessions were revoked on Modal.");
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    const response = await apiFetch(`/api/guests/${revokeTarget.id}`, { method: "DELETE" });
    if (!response.ok) toast(await responseError(response), "error");
    else {
      setGuests((current) => current.filter((item) => item.id !== revokeTarget.id));
      toast("Guest account and sessions revoked.");
      setRevokeTarget(null);
    }
    setBusy(false);
  };

  return (
    <section className="admin-section guest-section">
      <div className="section-heading"><div><p className="overline">Controlled sharing</p><h2>Guest access</h2><p>Issue individual credentials. Guests can listen and favorite, but cannot import, edit, or manage accounts.</p></div><button className="icon-button bordered" onClick={() => void load()} aria-label="Refresh guests"><RefreshCw size={16} /></button></div>
      <div className="guest-layout">
        <form className="guest-create" onSubmit={create}>
          <span className="guest-form-icon"><KeyRound size={20} /></span><h3>Create credentials</h3><p>A password is shown only once. Share it over a private channel.</p>
          <label>Username<input value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} placeholder="e.g. alex.listens" pattern="[a-z0-9._-]{3,32}" autoComplete="off" required /><small>3–32 lowercase letters, numbers, . _ or -</small></label>
          <label>Password <span className="optional">optional</span><span className="password-field"><input type="text" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Generate automatically" minLength={10} autoComplete="new-password" /><button type="button" className="icon-button" onClick={generatePassword} aria-label="Generate password"><RefreshCw size={15} /></button></span></label>
          <label>Access expires<select value={expiresDays} onChange={(event) => setExpiresDays(Number(event.target.value))}><option value={7}>After 7 days</option><option value={30}>After 30 days</option><option value={90}>After 90 days</option><option value={365}>After 1 year</option><option value={0}>Never</option></select></label>
          <button className="primary-button compact" disabled={busy || !username}><Plus size={16} />{busy ? "Creating…" : "Create guest"}</button>
          <div className="guest-security-note"><ShieldCheck size={16} /><span>Passwords are scrypt-hashed. Sessions expire after 30 days and can be revoked at any time.</span></div>
        </form>
        <div className="guest-list-wrap">
          <div className="guest-list-header"><span>Account</span><span>Status</span><span>Last login</span><span /></div>
          {loading ? <div className="guest-loading"><span className="spinner" /> Loading accounts…</div> : guests.length ? guests.map((guest) => {
            const expired = guest.expiresAt ? new Date(guest.expiresAt).getTime() <= Date.now() : false;
            return <div className="guest-row" key={guest.id}><div className="guest-identity"><span><UserRound size={16} /></span><div><strong>{guest.username}</strong><small>Created {relativeDate(guest.createdAt).toLowerCase()}{guest.expiresAt ? ` · Expires ${new Date(guest.expiresAt).toLocaleDateString()}` : " · No expiry"}</small></div></div><span className={cx("account-status", !guest.active || expired ? "inactive" : "active")}><i />{expired ? "Expired" : guest.active ? "Active" : "Suspended"}</span><span className="guest-last-login">{guest.lastLoginAt ? relativeDate(guest.lastLoginAt) : "Never"}</span><div className="guest-actions"><button className="icon-button subtle" onClick={() => void toggle(guest)} disabled={expired} title={guest.active ? "Suspend access" : "Resume access"}>{guest.active ? <Pause size={15} /> : <Play size={15} />}</button><button className="icon-button subtle danger-hover" onClick={() => setRevokeTarget(guest)} title="Revoke account"><Trash2 size={15} /></button></div></div>;
          }) : <div className="small-empty"><UserRound size={27} /><p>No guest accounts yet.</p><span>Created credentials will appear here.</span></div>}
        </div>
      </div>
      {created && <div className="credential-reveal"><div><span><Check size={17} /></span><div><strong>Credentials ready for {created.username}</strong><p>Copy the password now. It will not be shown again.</p></div><button className="icon-button" onClick={() => setCreated(null)}><X size={16} /></button></div><div className="credential-fields"><button onClick={() => void copy(created.username, "user")}><span>USERNAME</span><strong>{created.username}</strong>{copied === "user" ? <Check size={16} /> : <Copy size={16} />}</button><button onClick={() => void copy(created.password ?? "", "password")}><span>PASSWORD</span><strong>{created.password}</strong>{copied === "password" ? <Check size={16} /> : <Copy size={16} />}</button></div><button className="secondary-button" onClick={() => void copy(`Nameless Music+ access\nUsername: ${created.username}\nPassword: ${created.password}`, "invite")}><Clipboard size={15} />{copied === "invite" ? "Invitation copied" : "Copy invitation"}</button></div>}
      {revokeTarget && <div className="modal-backdrop"><div className="dialog confirm-dialog"><span className="danger-dialog-icon"><Trash2 size={22} /></span><div><p className="overline">Revoke access</p><h2>Delete {revokeTarget.username}?</h2><p>The account, active sessions, favorites, and listening history will be permanently removed.</p></div><div className="dialog-actions"><button className="secondary-button" onClick={() => setRevokeTarget(null)}>Cancel</button><button className="danger-button" onClick={() => void revoke()} disabled={busy}>{busy ? "Revoking…" : "Revoke account"}</button></div></div></div>}
    </section>
  );
}
