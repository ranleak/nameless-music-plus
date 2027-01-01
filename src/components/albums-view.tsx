"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Disc3, Play } from "lucide-react";
import type { Track } from "@/lib/types";
import { formatTime } from "@/lib/utils";
import { Artwork } from "./artwork";
import { usePlayer } from "./player-provider";
import { TrackList } from "./track-list";

interface AlbumGroup { key: string; name: string; artist: string; tracks: Track[]; newest: string }

export function AlbumsView({ query }: { query: string }) {
  const player = usePlayer();
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState("recent");
  const albums = useMemo(() => {
    const map = new Map<string, AlbumGroup>();
    for (const track of player.tracks) {
      const key = `${track.album}\0${track.artist}`;
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(track);
        if (track.createdAt > existing.newest) existing.newest = track.createdAt;
      } else map.set(key, { key, name: track.album, artist: track.artist, tracks: [track], newest: track.createdAt });
    }
    const needle = query.trim().toLowerCase();
    const result = [...map.values()].filter((album) => !needle || `${album.name} ${album.artist} ${album.tracks.map((track) => track.genre).join(" ")}`.toLowerCase().includes(needle));
    return result.sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "artist" ? a.artist.localeCompare(b.artist) : b.newest.localeCompare(a.newest));
  }, [player.tracks, query, sort]);
  const album = albums.find((item) => item.key === selected);

  if (album) {
    const duration = album.tracks.reduce((sum, track) => sum + track.duration, 0);
    return (
      <div className="view-page album-detail page-enter">
        <button className="back-button" onClick={() => setSelected(null)}><ArrowLeft size={16} /> All albums</button>
        <header className="album-hero" style={{ "--album-accent": album.tracks[0].accent } as React.CSSProperties}>
          <Artwork track={album.tracks[0]} />
          <div><p className="overline">Album</p><h1>{album.name}</h1><p className="album-artist">{album.artist}</p><p>{album.tracks[0].genre} {album.tracks[0].year ? `· ${album.tracks[0].year}` : ""} · {album.tracks.length} tracks · {formatTime(duration)}</p><button className="primary-button compact" onClick={() => player.playTrack(album.tracks[0], album.tracks)}><Play size={16} fill="currentColor" /> Play album</button></div>
        </header>
        <TrackList items={album.tracks} showAlbum={false} />
      </div>
    );
  }

  return (
    <div className="view-page page-enter">
      <header className="view-header"><div><p className="overline">Sequenced listening</p><h1>Albums</h1><p>{albums.length} releases, grouped from your own metadata.</p></div><select className="standalone-select" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently added</option><option value="name">Album A–Z</option><option value="artist">Artist A–Z</option></select></header>
      {albums.length ? <div className="album-grid">{albums.map((item, index) => (
        <button className="album-card reveal-item" style={{ "--reveal-index": Math.min(index, 12) } as React.CSSProperties} key={item.key} onClick={() => setSelected(item.key)}>
          <div className="album-card-art"><Artwork track={item.tracks[0]} /><span><Play size={20} fill="currentColor" /></span>{item.tracks.some((track) => track.lossless) && <i>LOSSLESS</i>}</div>
          <strong>{item.name}</strong><span>{item.artist}</span><small>{item.tracks.length} {item.tracks.length === 1 ? "track" : "tracks"} · {formatTime(item.tracks.reduce((sum, track) => sum + track.duration, 0))}</small>
        </button>
      ))}</div> : <div className="empty-state"><Disc3 size={34} /><h2>No albums found.</h2><p>Try another search, or import music with album metadata.</p></div>}
    </div>
  );
}
