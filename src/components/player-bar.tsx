"use client";

import { useState } from "react";
import {
  Activity, ChevronDown, Gauge, Heart, ListMusic, Maximize2, Pause, Play,
  Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Trash2, Volume1, Volume2, VolumeX, X,
} from "lucide-react";
import { formatTime, cx } from "@/lib/utils";
import { Artwork } from "./artwork";
import { usePlaybackProgress, usePlayer } from "./player-provider";

export function PlayerBar({ onOpenDebug, debugOpen }: { onOpenDebug: () => void; debugOpen: boolean }) {
  const player = usePlayer();
  const progress = usePlaybackProgress();
  const [queueOpen, setQueueOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const track = player.currentTrack;
  const favorite = track ? player.favorites.includes(track.id) : false;
  const duration = progress.duration || track?.duration || 0;
  const position = duration ? Math.min(100, (progress.currentTime / duration) * 100) : 0;

  const cycleRepeat = () => {
    const next = player.preferences.repeat === "off" ? "all" : player.preferences.repeat === "all" ? "one" : "off";
    player.updatePreferences({ repeat: next });
  };

  return (
    <>
      <section className={cx("now-playing-overlay", expanded && "open")} aria-hidden={!expanded} style={{ "--now-accent": track?.accent ?? "#fa3155" } as React.CSSProperties}>
        <div className="now-playing-ambient" />
        <button className="icon-button now-playing-close" onClick={() => setExpanded(false)} aria-label="Close now playing"><ChevronDown size={25} /></button>
        <div className="now-playing-content">
          <div className="now-playing-art-wrap">
            <Artwork track={track} playing={player.isPlaying} className="now-playing-art" />
          </div>
          <div className="now-playing-details">
            <p className="overline">Now playing · {track?.lossless ? "Lossless source" : "High quality"}</p>
            <h2>{track?.title ?? "Choose something to play"}</h2>
            <p className="now-playing-artist">{track?.artist ?? "Your personal collection"}</p>
            <p className="now-playing-album">{track?.album} {track?.year ? `· ${track.year}` : ""}</p>
            <div className="now-playing-specs">
              <span>{track?.codec ?? "—"}</span><span>{track?.sampleRate ? `${(track.sampleRate / 1000).toFixed(1)} kHz` : "—"}</span><span>{track?.bitDepth ? `${track.bitDepth}-bit` : track?.channels === 2 ? "Stereo" : "—"}</span>
            </div>
            <div className="expanded-up-next">
              <p className="overline">Up next</p>
              {player.queue.filter((item) => item.id !== track?.id).slice(0, 3).map((item) => (
                <button key={item.id} onClick={() => player.playTrack(item, player.queue)}>
                  <Artwork track={item} /><span><strong>{item.title}</strong><small>{item.artist}</small></span><Play size={15} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <aside className={cx("queue-panel", queueOpen && "open")} aria-hidden={!queueOpen}>
        <div className="panel-heading"><div><p className="overline">Playback</p><h3>Up next</h3></div><button className="icon-button" onClick={() => setQueueOpen(false)} aria-label="Close queue"><X size={19} /></button></div>
        <div className="queue-list">
          {player.queue.map((item, index) => (
            <div className={cx("queue-item", item.id === track?.id && "active")} key={`${item.id}-${index}`}>
              <button className="queue-track" onClick={() => player.playTrack(item, player.queue)}>
                <span className="queue-index">{item.id === track?.id && player.isPlaying ? <span className="mini-eq"><i /><i /><i /></span> : String(index + 1).padStart(2, "0")}</span>
                <Artwork track={item} />
                <span><strong>{item.title}</strong><small>{item.artist}</small></span>
              </button>
              <button className="icon-button subtle" onClick={() => player.removeFromQueue(item.id)} aria-label={`Remove ${item.title} from queue`}><X size={14} /></button>
            </div>
          ))}
          {!player.queue.length && <div className="small-empty"><ListMusic size={26} /><p>Your queue is clear.</p></div>}
        </div>
        <button className="text-button queue-clear" onClick={player.clearQueue}><Trash2 size={14} /> Clear upcoming</button>
      </aside>

      <footer className="player-bar">
        <div className="player-track">
          {track ? (
            <>
              <button className="player-art-button" onClick={() => setExpanded(true)} aria-label="Expand now playing"><Artwork track={track} playing={player.isPlaying} /><Maximize2 size={13} /></button>
              <div className="player-track-copy"><strong>{track.title}</strong><span>{track.artist}</span></div>
              <button className={cx("icon-button subtle player-heart", favorite && "is-favorite")} onClick={() => void player.toggleFavorite(track.id)} aria-label={favorite ? "Remove from favorites" : "Add to favorites"}><Heart size={17} fill={favorite ? "currentColor" : "none"} /></button>
            </>
          ) : <div className="player-track-copy empty"><strong>Nameless Music+</strong><span>Select a track to begin</span></div>}
        </div>

        <div className="player-center">
          <div className="player-controls">
            <button className={cx("icon-button control-secondary", player.preferences.shuffle && "active")} onClick={() => player.updatePreferences({ shuffle: !player.preferences.shuffle })} aria-label="Toggle shuffle"><Shuffle size={16} /></button>
            <button className="icon-button" onClick={player.previous} aria-label="Previous track"><SkipBack size={20} fill="currentColor" /></button>
            <button className="play-toggle" onClick={player.togglePlayback} aria-label={player.isPlaying ? "Pause" : "Play"} disabled={!player.tracks.length}>
              {player.isBuffering ? <span className="spinner dark" /> : player.isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
            </button>
            <button className="icon-button" onClick={player.next} aria-label="Next track"><SkipForward size={20} fill="currentColor" /></button>
            <button className={cx("icon-button control-secondary", player.preferences.repeat !== "off" && "active")} onClick={cycleRepeat} aria-label={`Repeat ${player.preferences.repeat}`}>
              {player.preferences.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
            </button>
          </div>
          <div className="seek-row">
            <span>{formatTime(progress.currentTime)}</span>
            <input
              className="range-input seek-input"
              type="range"
              min={0}
              max={duration || 0}
              step={0.05}
              value={Math.min(progress.currentTime, duration || 0)}
              onChange={(event) => progress.seek(Number(event.target.value))}
              style={{ "--range-progress": `${position}%` } as React.CSSProperties}
              aria-label="Seek"
              disabled={!track}
            />
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="player-actions">
          {player.playbackError && <span className="player-error" title={player.playbackError}>Stream error</span>}
          <button className={cx("icon-button player-debug", debugOpen && "active")} onClick={onOpenDebug} aria-label="Toggle streaming statistics" title="Stats for listeners (D)"><Activity size={18} /></button>
          <button className={cx("icon-button player-queue", queueOpen && "active")} onClick={() => setQueueOpen((value) => !value)} aria-label="Toggle queue"><ListMusic size={19} /></button>
          <div className="rate-control" title="Playback speed"><Gauge size={15} /><select value={progress.playbackRate} onChange={(event) => progress.setPlaybackRate(Number(event.target.value))} aria-label="Playback speed"><option value={0.75}>0.75×</option><option value={1}>1×</option><option value={1.25}>1.25×</option><option value={1.5}>1.5×</option><option value={2}>2×</option></select></div>
          <div className="volume-control">
            <button className="icon-button" onClick={() => progress.setVolume(progress.volume ? 0 : 0.82)} aria-label={progress.volume ? "Mute" : "Unmute"}>{progress.volume === 0 ? <VolumeX size={18} /> : progress.volume < 0.45 ? <Volume1 size={18} /> : <Volume2 size={18} />}</button>
            <input className="range-input" type="range" min={0} max={1} step={0.01} value={progress.volume} onChange={(event) => progress.setVolume(Number(event.target.value))} style={{ "--range-progress": `${progress.volume * 100}%` } as React.CSSProperties} aria-label="Volume" />
          </div>
        </div>
      </footer>
    </>
  );
}
