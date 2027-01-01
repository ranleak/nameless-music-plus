"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, Grid2X2, List, Music2, Play, SearchX, Shuffle, SlidersHorizontal, X } from "lucide-react";
import type { Track } from "@/lib/types";
import { apiFetch, responseError } from "@/lib/client-api";
import { cx, formatTime } from "@/lib/utils";
import { Artwork } from "./artwork";
import { usePlayer } from "./player-provider";
import { toast } from "./toast-region";
import { TrackCard, TrackList } from "./track-list";

type Scope = "all" | "favorites";

export function LibraryView({ query, onClearQuery, scope = "all" }: { query: string; onClearQuery: () => void; scope?: Scope }) {
  const player = usePlayer();
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const [genre, setGenre] = useState("all");
  const [quality, setQuality] = useState<"all" | "lossless" | "lossy">("all");
  const [visibleCount, setVisibleCount] = useState(60);
  const [editing, setEditing] = useState<Track | null>(null);
  const [deleting, setDeleting] = useState<Track | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const preferences = player.preferences;
  const genres = useMemo(() => [...new Set(player.tracks.map((track) => track.genre))].sort(), [player.tracks]);

  const filtered = useMemo(() => {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    const result = player.tracks.filter((track) => {
      if (scope === "favorites" && !player.favorites.includes(track.id)) return false;
      if (genre !== "all" && track.genre !== genre) return false;
      if (quality === "lossless" && !track.lossless) return false;
      if (quality === "lossy" && track.lossless) return false;
      if (deferredQuery) {
        const haystack = `${track.title} ${track.artist} ${track.album} ${track.genre} ${track.year ?? ""} ${track.codec}`.toLowerCase();
        if (!haystack.includes(deferredQuery)) return false;
      }
      return true;
    });
    return result.sort((a, b) => {
      switch (preferences.sort) {
        case "title": return collator.compare(a.title, b.title);
        case "artist": return collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title);
        case "album": return collator.compare(a.album, b.album) || collator.compare(a.title, b.title);
        case "duration": return b.duration - a.duration;
        case "plays": return b.playCount - a.playCount || collator.compare(a.title, b.title);
        case "year": return (b.year ?? 0) - (a.year ?? 0);
        default: return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [player.tracks, player.favorites, deferredQuery, genre, quality, preferences.sort, scope]);

  useEffect(() => setVisibleCount(60), [deferredQuery, genre, quality, preferences.sort, scope]);
  const visible = filtered.slice(0, visibleCount);
  const totalSeconds = filtered.reduce((sum, track) => sum + track.duration, 0);
  const losslessCount = filtered.filter((track) => track.lossless).length;
  const filtersActive = Boolean(query || genre !== "all" || quality !== "all");

  const clearFilters = () => {
    onClearQuery();
    setGenre("all");
    setQuality("all");
  };

  const playAll = () => {
    if (filtered[0]) player.playTrack(filtered[0], filtered);
  };
  const shuffleAll = () => {
    if (!filtered.length) return;
    player.updatePreferences({ shuffle: true });
    player.playTrack(filtered[Math.floor(Math.random() * filtered.length)], filtered);
  };
  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await player.deleteTrack(deleting.id);
      toast(`“${deleting.title}” removed from your library.`);
      setDeleting(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Delete failed", "error");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="view-page library-page page-enter">
      <header className="view-header">
        <div><p className="overline">{scope === "favorites" ? "Your shortlist" : "Personal collection"}</p><h1>{scope === "favorites" ? "Favorites" : "Library"}</h1><p>{filtered.length} {filtered.length === 1 ? "track" : "tracks"}<span>·</span>{formatTime(totalSeconds)}<span>·</span>{losslessCount} lossless</p></div>
        <div className="view-header-actions"><button className="secondary-button" onClick={shuffleAll} disabled={!filtered.length}><Shuffle size={16} /> Shuffle</button><button className="primary-button compact" onClick={playAll} disabled={!filtered.length}><Play size={16} fill="currentColor" /> Play</button></div>
      </header>
      <div className="library-toolbar">
        <div className="filter-group"><SlidersHorizontal size={15} /><select value={genre} onChange={(event) => setGenre(event.target.value)} aria-label="Filter by genre"><option value="all">All genres</option>{genres.map((item) => <option key={item}>{item}</option>)}</select></div>
        <div className="segmented quality-filter" aria-label="Filter by quality">
          <button className={quality === "all" ? "active" : ""} onClick={() => setQuality("all")}>All</button><button className={quality === "lossless" ? "active" : ""} onClick={() => setQuality("lossless")}>Lossless</button><button className={quality === "lossy" ? "active" : ""} onClick={() => setQuality("lossy")}>Lossy</button>
        </div>
        <div className="toolbar-spacer" />
        <div className="filter-group sort-control"><ArrowDownUp size={14} /><select value={preferences.sort} onChange={(event) => player.updatePreferences({ sort: event.target.value })} aria-label="Sort tracks"><option value="recent">Recently added</option><option value="title">Title A–Z</option><option value="artist">Artist A–Z</option><option value="album">Album A–Z</option><option value="duration">Longest first</option><option value="plays">Most played</option><option value="year">Release year</option></select></div>
        <div className="segmented view-switch"><button className={preferences.view === "list" ? "active" : ""} onClick={() => player.updatePreferences({ view: "list" })} aria-label="List view"><List size={16} /></button><button className={preferences.view === "grid" ? "active" : ""} onClick={() => player.updatePreferences({ view: "grid" })} aria-label="Grid view"><Grid2X2 size={15} /></button></div>
      </div>
      {visible.length ? (
        <>
          {preferences.view === "list" ? (
            <TrackList items={visible} onEdit={player.user?.role === "admin" ? setEditing : undefined} onDelete={player.user?.role === "admin" ? setDeleting : undefined} />
          ) : (
            <div className="track-grid">{visible.map((track) => <TrackCard key={track.id} track={track} context={visible} />)}</div>
          )}
          {visibleCount < filtered.length && <button className="load-more secondary-button" onClick={() => setVisibleCount((count) => count + 60)}>Show 60 more <span>{filtered.length - visibleCount} remaining</span></button>}
        </>
      ) : (
        <div className="empty-state"><span>{filtersActive ? <SearchX size={31} /> : <Music2 size={31} />}</span><h2>{filtersActive ? "No matches in this frequency." : scope === "favorites" ? "Nothing hearted yet." : "Your library is ready for music."}</h2><p>{filtersActive ? "Try a different search or remove a filter." : scope === "favorites" ? "Use the heart beside any track and it will appear here." : "Import your personal collection from the Admin space."}</p>{filtersActive && <button className="secondary-button" onClick={clearFilters}><X size={15} /> Clear filters</button>}</div>
      )}
      {editing && <EditTrackDialog track={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleteBusy) setDeleting(null); }}>
          <div className="dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
            <Artwork track={deleting} />
            <div><p className="overline">Permanent action</p><h2 id="delete-title">Remove this track?</h2><p>“{deleting.title}” and its stored audio will be deleted. This cannot be undone.</p></div>
            <div className="dialog-actions"><button className="secondary-button" onClick={() => setDeleting(null)} disabled={deleteBusy}>Keep track</button><button className="danger-button" onClick={() => void remove()} disabled={deleteBusy}>{deleteBusy ? "Removing…" : "Delete track"}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function EditTrackDialog({ track, onClose }: { track: Track; onClose: () => void }) {
  const player = usePlayer();
  const [form, setForm] = useState({ title: track.title, artist: track.artist, album: track.album, genre: track.genre, year: track.year?.toString() ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await apiFetch(`/api/tracks/${track.id}`, { method: "PATCH", body: JSON.stringify({ ...form, year: form.year ? Number(form.year) : null }) });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as { track: Track };
      player.upsertTrack(data.track);
      toast("Metadata updated.");
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save metadata", "error");
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form className="dialog edit-dialog" onSubmit={save}>
        <div className="dialog-heading"><div><p className="overline">Metadata</p><h2>Edit track</h2></div><button type="button" className="icon-button" onClick={onClose}><X size={19} /></button></div>
        <div className="edit-track-summary"><Artwork track={track} /><div><strong>{track.codec} · {track.container}</strong><span>{track.sampleRate ? `${(track.sampleRate / 1000).toFixed(1)} kHz` : "Unknown sample rate"}</span></div></div>
        <div className="form-grid"><label>Title<input value={form.title} onChange={(event) => set("title", event.target.value)} required /></label><label>Artist<input value={form.artist} onChange={(event) => set("artist", event.target.value)} required /></label><label>Album<input value={form.album} onChange={(event) => set("album", event.target.value)} required /></label><label>Genre<input value={form.genre} onChange={(event) => set("genre", event.target.value)} required /></label><label>Year<input inputMode="numeric" pattern="[0-9]{4}" value={form.year} onChange={(event) => set("year", event.target.value)} placeholder="YYYY" /></label></div>
        <div className="dialog-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button compact" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
      </form>
    </div>
  );
}
