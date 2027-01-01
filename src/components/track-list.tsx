"use client";

import { Edit3, Heart, Pause, Play, Trash2 } from "lucide-react";
import type { Track } from "@/lib/types";
import { cx, formatTime } from "@/lib/utils";
import { Artwork } from "./artwork";
import { usePlayer } from "./player-provider";
import { toast } from "./toast-region";

export function TrackList({ items, showAlbum = true, onEdit, onDelete }: { items: Track[]; showAlbum?: boolean; onEdit?: (track: Track) => void; onDelete?: (track: Track) => void }) {
  const player = usePlayer();
  return (
    <div className={cx("track-table", !showAlbum && "no-album")} role="table" aria-label="Tracks">
      <div className="track-table-head" role="row">
        <span>#</span><span>Title</span>{showAlbum && <span>Album</span>}<span>Quality</span><span>Plays</span><span>Time</span><span />
      </div>
      <div className="track-table-body">
        {items.map((track, index) => {
          const active = player.currentTrack?.id === track.id;
          const favorite = player.favorites.includes(track.id);
          return (
            <div className={cx("track-row", active && "active")} role="row" key={track.id} onDoubleClick={() => player.playTrack(track, items)}>
              <span className="track-number">{active && player.isPlaying ? <span className="mini-eq"><i /><i /><i /></span> : String(index + 1).padStart(2, "0")}</span>
              <div className="track-primary">
                <button className="track-art-play" onClick={() => active ? player.togglePlayback() : player.playTrack(track, items)} aria-label={`${active && player.isPlaying ? "Pause" : "Play"} ${track.title}`}>
                  <Artwork track={track} />
                  <span>{active && player.isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</span>
                </button>
                <div><strong>{track.title}</strong><span>{track.artist}</span></div>
              </div>
              {showAlbum && <span className="track-album" title={track.album}>{track.album}</span>}
              <span className="quality-cell"><i className={track.lossless ? "lossless-badge" : "codec-badge"}>{track.lossless ? "LOSSLESS" : track.codec}</i></span>
              <span className="track-plays">{track.playCount || "—"}</span>
              <span className="track-duration">{formatTime(track.duration)}</span>
              <div className="track-actions">
                <button className={cx("icon-button subtle", favorite && "is-favorite")} onClick={() => void player.toggleFavorite(track.id).catch((error) => toast(error.message, "error"))} aria-label={favorite ? "Remove favorite" : "Favorite"}><Heart size={16} fill={favorite ? "currentColor" : "none"} /></button>
                {onEdit && <button className="icon-button subtle admin-track-action" onClick={() => onEdit(track)} aria-label={`Edit ${track.title}`}><Edit3 size={15} /></button>}
                {onDelete && <button className="icon-button subtle admin-track-action danger-hover" onClick={() => onDelete(track)} aria-label={`Delete ${track.title}`}><Trash2 size={15} /></button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TrackCard({ track, context, compact = false }: { track: Track; context: Track[]; compact?: boolean }) {
  const player = usePlayer();
  const active = player.currentTrack?.id === track.id;
  const favorite = player.favorites.includes(track.id);
  return (
    <article className={cx("track-card", compact && "compact", active && "active")}>
      <div className="track-card-art">
        <Artwork track={track} playing={active && player.isPlaying} />
        <button className="card-play" onClick={() => active ? player.togglePlayback() : player.playTrack(track, context)} aria-label={`Play ${track.title}`}>{active && player.isPlaying ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
        <button className={cx("card-favorite icon-button", favorite && "is-favorite")} onClick={() => void player.toggleFavorite(track.id)} aria-label="Toggle favorite"><Heart size={16} fill={favorite ? "currentColor" : "none"} /></button>
      </div>
      <div className="track-card-copy"><strong>{track.title}</strong><span>{track.artist}</span>{!compact && <small>{track.album}</small>}</div>
    </article>
  );
}
