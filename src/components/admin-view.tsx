"use client";

import { useState } from "react";
import { Activity, Check, Cloud, KeyRound, ServerCog, UploadCloud } from "lucide-react";
import { cx } from "@/lib/utils";
import { GuestManager } from "./guest-manager";
import { usePlayer } from "./player-provider";
import { UploadManager } from "./upload-manager";

type Tab = "import" | "guests" | "system";

export function AdminView() {
  const player = usePlayer();
  const [tab, setTab] = useState<Tab>("import");
  return (
    <div className="view-page admin-page page-enter">
      <header className="view-header"><div><p className="overline">Owner controls</p><h1>Admin</h1><p>Import, preserve, share, and inspect your private listening infrastructure.</p></div><span className="admin-owner-badge"><i /> {player.user?.username} · Owner</span></header>
      <nav className="admin-tabs" aria-label="Admin sections"><button className={tab === "import" ? "active" : ""} onClick={() => setTab("import")}><UploadCloud size={16} /> Import</button><button className={tab === "guests" ? "active" : ""} onClick={() => setTab("guests")}><KeyRound size={16} /> Guest access</button><button className={tab === "system" ? "active" : ""} onClick={() => setTab("system")}><ServerCog size={16} /> System</button></nav>
      <div className="admin-tab-content" key={tab}>
        {tab === "import" && <UploadManager />}
        {tab === "guests" && <GuestManager />}
        {tab === "system" && <SystemPanel />}
      </div>
    </div>
  );
}

function SystemPanel() {
  const player = usePlayer();
  return (
    <section className="admin-section system-section">
      <div className="section-heading"><div><p className="overline">Deployment</p><h2>System status</h2><p>A transparent view of the active audio path.</p></div><span className={cx("system-online", player.mode === "modal" && "modal")}><i />{player.mode === "modal" ? "Modal connected" : "Preview adapter"}</span></div>
      <div className="system-grid">
        <div className="system-card"><Cloud size={22} /><p className="overline">Compute & storage</p><h3>{player.mode === "modal" ? "Modal.com" : "Local development"}</h3><p>{player.mode === "modal" ? "Authentication, SQLite state, audio masters, conversion workers, and byte-range streams are running on Modal." : "The UI is using its development adapter. Set MODAL_API_URL to switch every data and audio operation to your deployed Modal app."}</p><dl><div><dt>Audio conversion</dt><dd>{player.mode === "modal" ? "ffmpeg workers" : "Modal only"}</dd></div><div><dt>Persistent masters</dt><dd>{player.mode === "modal" ? "Modal Volume" : "Temporary preview"}</dd></div><div><dt>Verbose server logs</dt><dd>{player.preferences.verbose ? "Requested" : "Off"}</dd></div></dl></div>
        <div className="system-card"><Activity size={22} /><p className="overline">This browser</p><h3>{player.nativeAlac ? "Native ALAC playback" : "Compatibility playback"}</h3><p>{player.nativeAlac ? "This browser advertises ALAC decoding. Lossless ALAC masters are requested directly." : "This browser does not advertise ALAC decoding. Modal serves a cached, seekable AAC fallback for ALAC masters."}</p><dl><div><dt>ALAC support</dt><dd>{player.nativeAlac === null ? "Detecting" : player.nativeAlac ? "Available" : "Fallback active"}</dd></div><div><dt>Library tracks</dt><dd>{player.tracks.length}</dd></div><div><dt>Lossless masters</dt><dd>{player.tracks.filter((track) => track.lossless).length}</dd></div></dl></div>
      </div>
      {player.notice && <div className="preview-notice"><strong>Preview mode is explicitly active.</strong><p>{player.notice}</p></div>}
      <div className="function-map"><p className="overline">Modal subfunction map</p>{[
        ["probe_media", "ffprobe stream analysis and embedded metadata"],
        ["convert_to_alac", "Lossless preservation and ALAC normalization"],
        ["convert_lossy", "512 kbps AAC / M4A normalization"],
        ["create_playback_copy", "Seekable browser compatibility transcode"],
        ["process_upload", "Durable asynchronous import orchestration"],
        ["api", "FastAPI sessions, guests, library and ranged streams"],
      ].map(([name, description]) => <div key={name}><Check size={14} /><code>{name}</code><span>{description}</span></div>)}</div>
      <div className="verbose-setting"><div><strong>Optional verbose diagnostics</strong><p>Send X-Nameless-Verbose with API requests, enable browser event logging, and include ffmpeg command details when NAMELESS_VERBOSE is enabled on Modal.</p></div><label className="switch"><input type="checkbox" checked={player.preferences.verbose} onChange={() => player.updatePreferences({ verbose: !player.preferences.verbose })} /><span /></label></div>
    </section>
  );
}
