"use client";

import { useMemo } from "react";
import { ArrowRight, AudioLines, Clock3, Disc3, Play, Sparkles } from "lucide-react";
import type { Track } from "@/lib/types";
import { formatBytes, formatTime } from "@/lib/utils";
import { Artwork } from "./artwork";
import { usePlayer } from "./player-provider";
import { TrackCard } from "./track-list";

export function HomeView({ onBrowse }: { onBrowse: () => void }) {
  const player = usePlayer();
  const { tracks, history } = player;
  const featured = tracks[0] ?? null;
  const recent = tracks.slice(0, 8);
  const jumpBack = useMemo(() => {
    const seen = new Set<string>();
    const result: Track[] = [];
    for (const event of history) {
      if (seen.has(event.trackId)) continue;
      const track = tracks.find((item) => item.id === event.trackId);
      if (track) { result.push(track); seen.add(track.id); }
      if (result.length === 6) break;
    }
    return result.length ? result : tracks.slice(0, 6);
  }, [history, tracks]);
  const albums = new Set(tracks.map((track) => `${track.album}-${track.artist}`)).size;
  const lossless = tracks.filter((track) => track.lossless).length;
  const seconds = tracks.reduce((sum, track) => sum + track.duration, 0);
  const bytes = tracks.reduce((sum, track) => sum + track.fileSize, 0);
  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    tracks.forEach((track) => counts.set(track.genre, (counts.get(track.genre) ?? 0) + 1));
    const result = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { result, max: result[0]?.[1] ?? 1 };
  }, [tracks]);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="home-view">
      <section className="home-hero" style={{ "--hero-accent": featured?.accent ?? "#fa3155" } as React.CSSProperties}>
        <div className="hero-ambient" />
        <div className="hero-grid" />
        <div className="hero-copy">
          <p className="overline hero-kicker"><span /> {greeting}, {player.user?.username}</p>
          <h1><span>Music at its</span><br /><em>purest.</em></h1>
          <p className="hero-description">A private home for the records you love. Original detail, universal playback, absolutely nothing in the way.</p>
          <div className="hero-actions"><button className="primary-button" onClick={() => featured && player.playTrack(featured, tracks)} disabled={!featured}><Play size={17} fill="currentColor" /> Play latest</button><button className="glass-button" onClick={onBrowse}>Explore library <ArrowRight size={16} /></button></div>
          <div className="hero-metrics"><div><strong>{tracks.length}</strong><span>Tracks</span></div><div><strong>{albums}</strong><span>Albums</span></div><div><strong>{lossless}</strong><span>Lossless</span></div><div><strong>{Math.floor(seconds / 3600)}<small>h</small></strong><span>Listening</span></div></div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-disc"><Artwork track={featured} playing={player.isPlaying && player.currentTrack?.id === featured?.id} /><span className="hero-disc-ring" /></div>
          <div className="hero-floating-tag"><AudioLines size={16} /><span><strong>{featured?.lossless ? "Lossless" : "High quality"}</strong><small>{featured ? `${featured.codec} · ${featured.sampleRate ? (featured.sampleRate / 1000).toFixed(1) + " kHz" : "source"}` : "Your sound, preserved"}</small></span></div>
        </div>
        <div className="hero-scroll-cue"><span /> SCROLL TO EXPLORE</div>
      </section>

      <div className="home-content">
        <section className="content-section reveal-section">
          <div className="section-heading"><div><p className="overline"><Clock3 size={13} /> Your rotation</p><h2>{history.length ? "Jump back in" : "Start listening"}</h2></div><button className="text-button" onClick={onBrowse}>View library <ArrowRight size={14} /></button></div>
          {jumpBack.length ? <div className="track-grid home-grid">{jumpBack.map((track) => <TrackCard key={track.id} track={track} context={jumpBack} compact />)}</div> : <EmptyHome onBrowse={onBrowse} />}
        </section>
        {recent.length > 0 && <section className="content-section reveal-section"><div className="section-heading"><div><p className="overline"><Sparkles size={13} /> Fresh imports</p><h2>Recently added</h2></div></div><div className="track-grid home-grid">{recent.slice(0, 6).map((track) => <TrackCard key={track.id} track={track} context={recent} />)}</div></section>}
        <section className="collection-insights reveal-section">
          <div className="insight-panel quality-insight"><p className="overline">Collection at a glance</p><h2>Every detail,<br />accounted for.</h2><p>Your library is analyzed at import. Storage is normalized without upsampling lossy audio into a lossless container.</p><dl><div><dt>Lossless tracks</dt><dd>{lossless} <span>/ {tracks.length}</span></dd></div><div><dt>Stored audio</dt><dd>{formatBytes(bytes)}</dd></div><div><dt>Total duration</dt><dd>{formatTime(seconds)}</dd></div></dl></div>
          <div className="insight-panel genre-insight"><p className="overline">Your listening spectrum</p><h2>Genres</h2><div className="genre-bars">{genres.result.map(([name, count]) => <div key={name}><span><strong>{name}</strong><small>{count} tracks</small></span><i><b style={{ width: `${(count / genres.max) * 100}%` }} /></i></div>)}</div>{!genres.result.length && <p>Genre insights will grow with your collection.</p>}<Disc3 className="insight-watermark" /></div>
        </section>
      </div>
    </div>
  );
}

function EmptyHome({ onBrowse }: { onBrowse: () => void }) {
  return <div className="empty-state"><Disc3 size={34} /><h2>Your first record starts here.</h2><p>Import audio from the Admin space, then return to your personal listening room.</p><button className="secondary-button" onClick={onBrowse}>Open library <ArrowRight size={15} /></button></div>;
}
