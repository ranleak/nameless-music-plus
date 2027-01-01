"use client";

import { useRef, useState } from "react";
import { AlertCircle, Check, FileAudio, LoaderCircle, Trash2, UploadCloud, X } from "lucide-react";
import type { Track } from "@/lib/types";
import { apiFetch, responseError } from "@/lib/client-api";
import { formatBytes, cx } from "@/lib/utils";
import { usePlayer } from "./player-provider";
import { toast } from "./toast-region";

type UploadStatus = "queued" | "uploading" | "probing" | "converting" | "ready" | "error";
interface UploadItem { id: string; file: File; progress: number; status: UploadStatus; message?: string }
const allowed = new Set(["flac", "wav", "wave", "aif", "aiff", "alac", "m4a", "mp4", "mp3", "aac", "ogg", "oga", "opus", "wma", "ape", "wv", "tta", "dsf", "dff"]);

export function UploadManager() {
  const player = usePlayer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);

  const update = (id: string, patch: Partial<UploadItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));

  const pollJob = async (item: UploadItem, jobId: string): Promise<void> => {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const response = await apiFetch(`/api/jobs/${jobId}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response, "Could not read import status."));
      const job = (await response.json()) as { status: UploadStatus | "complete" | "failed"; error?: string; track?: Track };
      if (job.status === "complete" || (job.status === "ready" && job.track)) {
        if (!job.track) throw new Error("Conversion completed without a track record.");
        player.upsertTrack(job.track);
        update(item.id, { status: "ready", progress: 100, message: `${job.track.codec} · stored on Modal` });
        return;
      }
      if (job.status === "failed" || job.status === "error") throw new Error(job.error || "Audio conversion failed.");
      update(item.id, { status: job.status === "probing" ? "probing" : job.status === "converting" ? "converting" : "queued", message: job.status === "probing" ? "Reading streams and metadata" : job.status === "converting" ? "ffmpeg is normalizing the master" : "Waiting for a Modal worker" });
    }
  };

  const uploadOne = async (item: UploadItem) => {
    update(item.id, { status: "uploading", progress: 0, message: "Sending original to secure storage" });
    const result = await new Promise<{ status: number; body: { jobId?: string; track?: Track; warning?: string; error?: string; detail?: string } }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload");
      xhr.responseType = "json";
      if (player.preferences.verbose) xhr.setRequestHeader("x-nameless-verbose", "1");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) update(item.id, { progress: Math.round((event.loaded / event.total) * 100) });
      };
      xhr.onerror = () => reject(new Error("Network interrupted during upload."));
      xhr.onload = () => resolve({ status: xhr.status, body: xhr.response ?? {} });
      const form = new FormData();
      form.append("file", item.file);
      xhr.send(form);
    });
    if (result.status === 201 && result.body.track) {
      player.upsertTrack(result.body.track);
      update(item.id, { status: "ready", progress: 100, message: result.body.warning ?? "Original stored by preview adapter" });
      return;
    }
    if (result.status === 202 && result.body.jobId) {
      update(item.id, { status: "queued", progress: 100, message: "Upload received · waiting for conversion" });
      await pollJob(item, result.body.jobId);
      return;
    }
    throw new Error(result.body.error ?? result.body.detail ?? "The server rejected this import.");
  };

  const enqueue = async (files: File[]) => {
    if (running) { toast("Wait for the current import batch to finish.", "info"); return; }
    const valid = files.filter((file) => allowed.has(file.name.split(".").pop()?.toLowerCase() ?? ""));
    if (valid.length !== files.length) toast(`${files.length - valid.length} unsupported file${files.length - valid.length === 1 ? " was" : "s were"} skipped.`, "error");
    if (!valid.length) return;
    const batch = valid.map((file) => ({ id: crypto.randomUUID(), file, progress: 0, status: "queued" as const, message: "Ready" }));
    setItems((current) => [...batch, ...current].slice(0, 40));
    setRunning(true);
    for (const item of batch) {
      try {
        await uploadOne(item);
        toast(`${item.file.name} is ready to play.`);
      } catch (error) {
        update(item.id, { status: "error", message: error instanceof Error ? error.message : "Import failed" });
      }
    }
    setRunning(false);
  };

  return (
    <section className="admin-section import-section">
      <div className="section-heading"><div><p className="overline">Personal ingest</p><h2>Import music</h2><p>Originals are inspected before the correct storage path is chosen.</p></div>{items.length > 0 && <button className="text-button" onClick={() => setItems((current) => current.filter((item) => item.status !== "ready"))} disabled={running}><Trash2 size={14} /> Clear completed</button>}</div>
      <div
        className={cx("upload-dropzone", dragging && "dragging", running && "running")}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); void enqueue([...event.dataTransfer.files]); }}
      >
        <input ref={inputRef} type="file" multiple accept="audio/*,.flac,.aiff,.ape,.dsf,.dff,.wma" onChange={(event) => { void enqueue([...(event.target.files ?? [])]); event.target.value = ""; }} />
        <span className="upload-icon"><UploadCloud size={29} /></span>
        <h3>{dragging ? "Release to import" : "Drop your audio here"}</h3>
        <p>FLAC, WAV, AIFF, ALAC, MP3, AAC, Ogg, Opus and more</p>
        <button className="secondary-button" onClick={() => inputRef.current?.click()} disabled={running}>Choose audio files</button>
        <small>Files are private and available only to authenticated accounts.</small>
      </div>
      <div className="conversion-policy"><div><span className="policy-icon lossless"><Check size={15} /></span><p><strong>Lossless sources</strong><small>Stored as ALAC in M4A. Existing ALAC streams are copied without re-encoding.</small></p></div><div><span className="policy-icon"><Check size={15} /></span><p><strong>Lossy sources</strong><small>Converted to AAC at 512 kbps in M4A, never mislabeled as lossless.</small></p></div><div><span className="policy-icon browser"><Check size={15} /></span><p><strong>Any modern browser</strong><small>Native ALAC where supported; a seekable 256 kbps AAC fallback otherwise.</small></p></div></div>
      {items.length > 0 && <div className="upload-queue">{items.map((item) => (
        <div className={cx("upload-item", item.status)} key={item.id}>
          <span className="upload-file-icon">{item.status === "ready" ? <Check size={18} /> : item.status === "error" ? <AlertCircle size={18} /> : ["probing", "converting"].includes(item.status) ? <LoaderCircle size={18} className="spin" /> : <FileAudio size={18} />}</span>
          <div className="upload-item-copy"><strong>{item.file.name}</strong><span>{item.message}</span><div className="upload-progress"><i style={{ width: `${item.progress}%` }} className={["probing", "converting", "queued"].includes(item.status) && item.progress === 100 ? "indeterminate" : ""} /></div></div>
          <div className="upload-item-meta"><span>{formatBytes(item.file.size)}</span><small>{item.status === "ready" ? "Ready" : item.status === "error" ? "Failed" : item.status === "uploading" ? `${item.progress}%` : item.status}</small></div>
          {!running && <button className="icon-button subtle" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))} aria-label="Remove upload entry"><X size={15} /></button>}
        </div>
      ))}</div>}
    </section>
  );
}
