"use client";

import { useState } from "react";
import { ArrowRight, AudioLines, Check, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { usePlayer } from "./player-provider";

export function LoginScreen({ previewHint = false }: { previewHint?: boolean }) {
  const { login } = usePlayer();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [capsLock, setCapsLock] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username, password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in.");
      setBusy(false);
    }
  };

  return (
    <main className="login-scene">
      <div className="login-backdrop" />
      <div className="login-vignette" />
      <header className="login-brand entrance entrance-1">
        <span className="brand-mark"><AudioLines size={19} strokeWidth={2.4} /></span>
        <span>Nameless Music<span className="brand-plus">+</span></span>
      </header>
      <section className="login-copy">
        <div className="login-eyebrow entrance entrance-2"><span /> Personal. Private. Lossless.</div>
        <h1 aria-label="Nothing between you and the music.">
          <span className="headline-mask"><span className="entrance entrance-3">Nothing between</span></span>
          <span className="headline-mask"><span className="entrance entrance-4">you and the <em>music.</em></span></span>
        </h1>
        <p className="entrance entrance-5">Your collection, preserved in extraordinary detail and streamed beautifully to every browser.</p>
        <div className="login-features entrance entrance-6">
          <span><Check size={14} /> ALAC ready</span>
          <span><Check size={14} /> Universal playback</span>
          <span><Check size={14} /> No public catalog</span>
        </div>
      </section>
      <section className="login-card entrance entrance-4" aria-labelledby="login-title">
        <div className="login-lock"><LockKeyhole size={21} /></div>
        <p className="overline">Private access</p>
        <h2 id="login-title">Welcome back.</h2>
        <p className="login-subtitle">Sign in to enter your listening space.</p>
        <form onSubmit={submit}>
          <label>
            <span>Username</span>
            <input
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Your username"
              required
              autoFocus
            />
          </label>
          <label>
            <span>Password</span>
            <span className="password-field">
              <input
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
                placeholder="Your password"
                required
              />
              <button type="button" className="icon-button password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <div className="login-form-meta">
            <span className={capsLock ? "caps-warning visible" : "caps-warning"}>Caps Lock is on</span>
            <span><ShieldCheck size={13} /> Secure session</span>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button login-submit" disabled={busy || !username || !password}>
            <span>{busy ? "Opening your library…" : "Enter Nameless"}</span>
            {!busy && <ArrowRight size={18} />}
            {busy && <span className="spinner" />}
          </button>
        </form>
        <div className="login-card-footer">
          {previewHint ? (
            <p><strong>Local preview</strong><br />Default credentials: <code>admin</code> / <code>nameless</code></p>
          ) : (
            <p>Authorized accounts only. Guest access is managed by the administrator.</p>
          )}
        </div>
      </section>
      <footer className="login-footer entrance entrance-6">NAMELESS MUSIC+ <span>·</span> PERSONAL AUDIO INFRASTRUCTURE</footer>
    </main>
  );
}
