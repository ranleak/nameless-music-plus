"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Check, Clipboard, Eraser, X } from "lucide-react";
import { formatBitrate, formatBytes, formatTime, cx } from "@/lib/utils";
import { usePlaybackProgress, usePlayer, usePlayerStats } from "./player-provider";

interface NetworkInformationLike { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean }

const readyLabels = ["Nothing", "Metadata", "Current data", "Future data", "Enough data"];
const networkLabels = ["Empty", "Idle", "Loading", "No source"];

export function DebugPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const player = usePlayer();
  const progress = usePlaybackProgress();
  const diagnostics = usePlayerStats();
  const [samples, setSamples] = useState<Array<{ buffer: number; bandwidth: number }>>([]);
  const [copied, setCopied] = useState(false);
  const [connection, setConnection] = useState<NetworkInformationLike>({});
  const track = player.currentTrack;
  const stats = diagnostics.stats;

  useEffect(() => {
    diagnostics.setDiagnosticsActive(open);
    if (open) {
      const nav = navigator as Navigator & { connection?: NetworkInformationLike };
      setConnection(nav.connection ?? {});
    }
    return () => diagnostics.setDiagnosticsActive(false);
    // The callbacks are stable for the lifetime of the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !player.isPlaying) return;
    setSamples((items) => [...items, { buffer: stats.bufferedAhead, bandwidth: stats.bandwidthKbps }].slice(-48));
  }, [stats, open, player.isPlaying]);

  const path = useMemo(() => {
    if (!samples.length) return "";
    return samples.map((sample, index) => {
      const x = (index / 47) * 300;
      const y = 57 - Math.min(1, sample.buffer / 30) * 50;
      return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
  }, [samples]);

  const actualCodec = player.mode === "modal" && track?.lossless && !player.nativeAlac
    ? "AAC 256k fallback"
    : track?.codec ?? "No stream";
  const snapshot = {
    service: "Nameless Music+",
    session: diagnostics.sessionId,
    backend: player.mode,
    track: track ? `${track.artist} — ${track.title}` : null,
    sourceCodec: track?.codec,
    playbackCodec: actualCodec,
    nativeAlac: player.nativeAlac,
    currentTime: progress.currentTime,
    duration: progress.duration,
    ...stats,
    userAgent: navigator.userAgent,
  };

  const copyStats = async () => {
    await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside className={cx("debug-panel", open && "open")} aria-hidden={!open} aria-label="Stats for listeners">
      <div className="debug-header">
        <div><span className="debug-live"><i /> LIVE</span><h3>Stats for listeners</h3></div>
        <button className="icon-button" onClick={onClose} aria-label="Close statistics"><X size={18} /></button>
      </div>
      <div className="debug-scroll">
        <div className="debug-track">
          <span className="debug-track-accent" style={{ background: track?.accent ?? "#fa3155" }} />
          <div><strong>{track?.title ?? "No active stream"}</strong><span>{track?.artist ?? "Select music to inspect playback"}</span></div>
          <Activity size={18} />
        </div>
        <div className="debug-graph">
          <div className="graph-labels"><span>BUFFER HEALTH</span><strong>{stats.bufferedAhead.toFixed(1)}s ahead</strong></div>
          <svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-label="Buffered seconds history">
            <defs><linearGradient id="bufferFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fa3155" stopOpacity=".32" /><stop offset="1" stopColor="#fa3155" stopOpacity="0" /></linearGradient></defs>
            <path className="graph-grid" d="M0 16H300 M0 40H300" />
            {path && <><path d={`${path} L300,64 L0,64 Z`} fill="url(#bufferFill)" /><path d={path} className="graph-line" /></>}
          </svg>
          <div className="graph-footer"><span>−20s</span><span>now</span></div>
        </div>
        <section className="debug-section">
          <p className="overline">Stream</p>
          <dl>
            <div><dt>Session</dt><dd>{diagnostics.sessionId}</dd></div>
            <div><dt>Backend</dt><dd><span className={cx("status-dot", player.mode === "modal" && "modal")} />{player.mode === "modal" ? "Modal" : "Local preview"}</dd></div>
            <div><dt>Playback codec</dt><dd className="accent-text">{actualCodec}</dd></div>
            <div><dt>Source / container</dt><dd>{track ? `${track.codec} / ${track.container}` : "—"}</dd></div>
            <div><dt>Native ALAC</dt><dd>{player.nativeAlac === null ? "Detecting" : player.nativeAlac ? "Supported" : "Not supported"}</dd></div>
            <div><dt>Source bitrate</dt><dd>{formatBitrate(track?.bitrate ?? 0)}</dd></div>
            <div><dt>PCM format</dt><dd>{track ? `${track.sampleRate ? (track.sampleRate / 1000).toFixed(1) + " kHz" : "—"} / ${track.bitDepth ? track.bitDepth + "-bit" : "lossy"} / ${track.channels}ch` : "—"}</dd></div>
          </dl>
        </section>
        <section className="debug-section">
          <p className="overline">Delivery</p>
          <dl>
            <div><dt>Buffer ahead / total</dt><dd>{stats.bufferedAhead.toFixed(1)}s / {stats.bufferedTotal.toFixed(1)}s</dd></div>
            <div><dt>Measured throughput</dt><dd>{stats.bandwidthKbps ? formatBitrate(stats.bandwidthKbps * 1000) : "Not exposed"}</dd></div>
            <div><dt>Transferred</dt><dd>{stats.transferBytes ? formatBytes(stats.transferBytes) : "Not exposed"}</dd></div>
            <div><dt>API round trip</dt><dd>{stats.latencyMs === null ? "Measuring…" : `${stats.latencyMs} ms`}</dd></div>
            <div><dt>Buffer underruns</dt><dd className={stats.stalls ? "warning-text" : ""}>{stats.stalls}</dd></div>
            <div><dt>Main-thread long tasks</dt><dd>{stats.longTasks}</dd></div>
            <div><dt>Ready / network</dt><dd>{readyLabels[stats.readyState]} / {networkLabels[stats.networkState] ?? "—"}</dd></div>
            <div><dt>Dropped video frames</dt><dd>N/A · audio only</dd></div>
          </dl>
        </section>
        <section className="debug-section">
          <p className="overline">Client</p>
          <dl>
            <div><dt>Position</dt><dd>{formatTime(progress.currentTime)} / {formatTime(progress.duration)}</dd></div>
            <div><dt>Playback rate</dt><dd>{progress.playbackRate}×</dd></div>
            <div><dt>Connection</dt><dd>{connection.effectiveType ?? "Not exposed"}{connection.rtt ? ` · ${connection.rtt}ms RTT` : ""}</dd></div>
            <div><dt>Viewport / DPR</dt><dd>{window.innerWidth}×{window.innerHeight} / {window.devicePixelRatio.toFixed(2)}</dd></div>
          </dl>
        </section>
        <section className="debug-section debug-log-section">
          <div className="debug-log-heading">
            <p className="overline">Event log</p>
            <label className="mini-toggle"><input type="checkbox" checked={player.preferences.verbose} onChange={() => player.updatePreferences({ verbose: !player.preferences.verbose })} /><span /> Verbose</label>
          </div>
          <div className="debug-logs">
            {diagnostics.logs.length ? diagnostics.logs.map((item) => <div key={item.id} className={item.level}><time>{item.time}</time><span>{item.message}</span></div>) : <p>Events will appear as playback changes.</p>}
          </div>
          <button className="text-button" onClick={diagnostics.clearLogs}><Eraser size={13} /> Clear log</button>
        </section>
      </div>
      <div className="debug-footer"><span>Sampling 2.5 Hz · rendering isolated</span><button className="icon-button" onClick={() => void copyStats()} aria-label="Copy statistics">{copied ? <Check size={16} /> : <Clipboard size={16} />}</button></div>
    </aside>
  );
}
