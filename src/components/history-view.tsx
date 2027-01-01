"use client";

import { Clock3, Play, RotateCcw } from "lucide-react";
import { Artwork } from "./artwork";
import { usePlayer } from "./player-provider";
import { formatTime, relativeDate } from "@/lib/utils";

export function HistoryView() {
  const player = usePlayer();
  const events = player.history.flatMap((event) => {
    const track = player.tracks.find((item) => item.id === event.trackId);
    return track ? [{ ...event, track }] : [];
  });
  return (
    <div className="view-page page-enter">
      <header className="view-header"><div><p className="overline">Your listening trail</p><h1>History</h1><p>The last {events.length} playback events on this account.</p></div>{events.length > 0 && <button className="secondary-button" onClick={() => player.playTrack(events[0].track, events.map((event) => event.track))}><RotateCcw size={15} /> Replay latest</button>}</header>
      {events.length ? <div className="history-list">{events.map((event, index) => <div className="history-item" key={event.id}><span className="history-time"><strong>{relativeDate(event.playedAt)}</strong><small>{new Date(event.playedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></span><span className="history-line"><i /></span><button className="history-track" onClick={() => player.playTrack(event.track, events.map((item) => item.track))}><Artwork track={event.track} /><span><strong>{event.track.title}</strong><small>{event.track.artist} · {event.track.album}</small></span><span className="history-codec">{event.track.codec}</span><span>{formatTime(event.track.duration)}</span><span className="history-play"><Play size={16} fill="currentColor" /></span></button><span className="history-index">{String(index + 1).padStart(2, "0")}</span></div>)}</div> : <div className="empty-state"><Clock3 size={34} /><h2>No listening history yet.</h2><p>Play something from your library. Events are stored privately per account.</p></div>}
    </div>
  );
}
