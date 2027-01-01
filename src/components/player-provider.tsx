"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiFetch, responseError } from "@/lib/client-api";
import {
  defaultPreferences,
  type BackendMode,
  type LibraryPayload,
  type PlayHistoryItem,
  type PlayerStats,
  type Preferences,
  type Track,
  type User,
} from "@/lib/types";

export interface DebugLogItem {
  id: number;
  time: string;
  level: "info" | "warn" | "error";
  message: string;
}

interface PlayerContextValue {
  status: "checking" | "signed-out" | "ready";
  user: User | null;
  mode: BackendMode | null;
  notice: string | null;
  tracks: Track[];
  queue: Track[];
  favorites: string[];
  history: PlayHistoryItem[];
  preferences: Preferences;
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackError: string | null;
  nativeAlac: boolean | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  playTrack: (track: Track, context?: Track[]) => void;
  togglePlayback: () => void;
  next: () => void;
  previous: () => void;
  removeFromQueue: (trackId: string) => void;
  clearQueue: () => void;
  toggleFavorite: (trackId: string) => Promise<void>;
  updatePreferences: (patch: Partial<Preferences>) => void;
  upsertTrack: (track: Track) => void;
  deleteTrack: (trackId: string) => Promise<void>;
}

interface ProgressContextValue {
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  playbackRate: number;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
}

interface StatsContextValue {
  stats: PlayerStats;
  logs: DebugLogItem[];
  sessionId: string;
  diagnosticsActive: boolean;
  setDiagnosticsActive: (active: boolean) => void;
  clearLogs: () => void;
}

const emptyStats: PlayerStats = {
  bufferedAhead: 0,
  bufferedTotal: 0,
  bandwidthKbps: 0,
  transferBytes: 0,
  stalls: 0,
  longTasks: 0,
  readyState: 0,
  networkState: 0,
  droppedFrames: null,
  playbackRate: 1,
  latencyMs: null,
};

const PlayerContext = createContext<PlayerContextValue | null>(null);
const ProgressContext = createContext<ProgressContextValue | null>(null);
const StatsContext = createContext<StatsContextValue | null>(null);

function shuffled(ids: string[]) {
  const result = [...ids];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function bufferInfo(audio: HTMLAudioElement) {
  let ahead = 0;
  let total = 0;
  for (let index = 0; index < audio.buffered.length; index += 1) {
    const start = audio.buffered.start(index);
    const end = audio.buffered.end(index);
    total += Math.max(0, end - start);
    if (audio.currentTime >= start && audio.currentTime <= end) ahead = Math.max(0, end - audio.currentTime);
  }
  return { ahead, total };
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<PlayerContextValue["status"]>("checking");
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<BackendMode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [history, setHistory] = useState<PlayHistoryItem[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const preferencesRef = useRef(preferences);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const currentTrackRef = useRef<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [nativeAlac, setNativeAlac] = useState<boolean | null>(null);
  const [progress, setProgress] = useState({ currentTime: 0, duration: 0, buffered: 0, volume: defaultPreferences.volume, playbackRate: 1 });
  const [stats, setStats] = useState<PlayerStats>(emptyStats);
  const [logs, setLogs] = useState<DebugLogItem[]>([]);
  const [diagnosticsActive, setDiagnosticsActiveState] = useState(false);
  const diagnosticsRef = useRef(false);
  const playIntentRef = useRef(false);
  const recordedTrackRef = useRef<string | null>(null);
  const sourceStartedRef = useRef(0);
  const shuffleBagRef = useRef<string[]>([]);
  const backStackRef = useRef<Track[]>([]);
  const stallsRef = useRef(0);
  const longTasksRef = useRef(0);
  const latencyRef = useRef<number | null>(null);
  const preferenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const logIdRef = useRef(0);
  const verboseRef = useRef(false);
  const sessionId = useMemo(() => `NM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, []);

  const appendLog = useCallback((level: DebugLogItem["level"], message: string) => {
    if (verboseRef.current && typeof console !== "undefined") console[level === "error" ? "error" : level === "warn" ? "warn" : "info"](`[Nameless] ${message}`);
    setLogs((items) => [
      { id: ++logIdRef.current, time: new Date().toLocaleTimeString(), level, message },
      ...items,
    ].slice(0, 40));
  }, []);

  const savePreferences = useCallback((next: Preferences) => {
    preferencesRef.current = next;
    verboseRef.current = next.verbose;
    if (preferenceTimerRef.current) clearTimeout(preferenceTimerRef.current);
    preferenceTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem("nameless.preferences", JSON.stringify(preferencesRef.current));
      } catch {
        // Server persistence still works when storage is unavailable.
      }
      void apiFetch("/api/preferences", { method: "PATCH", body: JSON.stringify(preferencesRef.current) }).catch(() => undefined);
    }, 450);
  }, []);

  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem("nameless.preferences", JSON.stringify(preferencesRef.current));
      } catch {
        // Ignore storage restrictions during page teardown.
      }
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const response = await apiFetch("/api/library", { cache: "no-store" });
    if (response.status === 401) {
      setStatus("signed-out");
      setUser(null);
      return;
    }
    if (!response.ok) throw new Error(await responseError(response, "Could not load your library."));
    const data = (await response.json()) as LibraryPayload;
    setTracks(data.tracks);
    setQueue((current) => (current.length ? current : data.tracks));
    setFavorites(data.favorites);
    setHistory(data.history);
    setUser(data.user);
    setMode(data.mode);
    setNotice(data.notice ?? null);
    let local: Partial<Preferences> = {};
    try {
      local = JSON.parse(localStorage.getItem("nameless.preferences") ?? "{}") as Partial<Preferences>;
    } catch {
      local = {};
    }
    const next = { ...defaultPreferences, ...local, ...data.preferences };
    preferencesRef.current = next;
    verboseRef.current = next.verbose;
    setPreferences(next);
    setProgress((value) => ({ ...value, volume: next.volume }));
    setStatus("ready");
  }, []);

  useEffect(() => {
    const probe = document.createElement("audio");
    const support = probe.canPlayType('audio/mp4; codecs="alac"') || probe.canPlayType("audio/alac");
    setNativeAlac(support !== "");
    void apiFetch("/api/auth/me")
      .then(async (response) => {
        if (!response.ok) {
          setStatus("signed-out");
          return;
        }
        await refreshLibrary();
      })
      .catch(() => setStatus("signed-out"));
  }, [refreshLibrary]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || nativeAlac === null) return;
    const useAlac = currentTrack.lossless && nativeAlac;
    const profile = useAlac ? "alac" : "aac";
    playIntentRef.current = playIntentRef.current || !audio.paused;
    recordedTrackRef.current = null;
    sourceStartedRef.current = performance.now();
    stallsRef.current = 0;
    setPlaybackError(null);
    setProgress((value) => ({ ...value, currentTime: 0, duration: currentTrack.duration, buffered: 0 }));
    audio.src = `/api/stream/${encodeURIComponent(currentTrack.id)}?profile=${profile}&verbose=${verboseRef.current ? 1 : 0}`;
    audio.playbackRate = progress.playbackRate;
    audio.load();
    appendLog("info", `Loading ${currentTrack.title} · ${profile.toUpperCase()} profile`);
    if (playIntentRef.current) {
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    }
    // The audio element deliberately owns the source; React never re-fetches it on progress updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, nativeAlac]);

  const selectTrack = useCallback((track: Track) => {
    playIntentRef.current = true;
    if (currentTrackRef.current?.id === track.id) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        void audio.play();
      }
    } else {
      setCurrentTrack(track);
    }
  }, []);

  const next = useCallback(() => {
    const current = currentTrackRef.current;
    if (!current || !queue.length) return;
    let following: Track | undefined;
    if (preferencesRef.current.shuffle) {
      if (!shuffleBagRef.current.length) {
        shuffleBagRef.current = shuffled(queue.map((track) => track.id).filter((id) => id !== current.id));
      }
      const id = shuffleBagRef.current.shift();
      following = queue.find((track) => track.id === id);
      if (!following && preferencesRef.current.repeat === "all") {
        shuffleBagRef.current = shuffled(queue.map((track) => track.id).filter((trackId) => trackId !== current.id));
        const nextId = shuffleBagRef.current.shift();
        following = queue.find((track) => track.id === nextId);
      }
    } else {
      const index = queue.findIndex((track) => track.id === current.id);
      following = queue[index + 1];
      if (!following && preferencesRef.current.repeat === "all") following = queue[0];
    }
    if (following) {
      backStackRef.current.push(current);
      selectTrack(following);
    } else {
      playIntentRef.current = false;
      audioRef.current?.pause();
      if (audioRef.current) audioRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  }, [queue, selectTrack]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setProgress((value) => ({ ...value, currentTime: 0 }));
      return;
    }
    const current = currentTrackRef.current;
    const prior = backStackRef.current.pop();
    if (prior) {
      selectTrack(prior);
      return;
    }
    if (!current) return;
    const index = queue.findIndex((track) => track.id === current.id);
    const target = queue[index - 1] ?? (preferencesRef.current.repeat === "all" ? queue[queue.length - 1] : undefined);
    if (target) selectTrack(target);
    else if (audio) audio.currentTime = 0;
  }, [queue, selectTrack]);

  const playTrack = useCallback((track: Track, context?: Track[]) => {
    const nextQueue = context?.length ? context : tracks;
    setQueue(nextQueue);
    shuffleBagRef.current = shuffled(nextQueue.map((item) => item.id).filter((id) => id !== track.id));
    backStackRef.current = [];
    selectTrack(track);
  }, [selectTrack, tracks]);

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!currentTrackRef.current) {
      if (tracks[0]) playTrack(tracks[0], tracks);
      return;
    }
    if (!audio) return;
    if (audio.paused) {
      playIntentRef.current = true;
      void audio.play().catch(() => setPlaybackError("Playback could not start. Try selecting the track again."));
    } else {
      playIntentRef.current = false;
      audio.pause();
    }
  }, [playTrack, tracks]);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Math.min(time, Number.isFinite(audio.duration) ? audio.duration : time));
    audio.currentTime = target;
    setProgress((value) => ({ ...value, currentTime: target }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    const safe = Math.max(0, Math.min(1, volume));
    if (audioRef.current) audioRef.current.volume = safe;
    setProgress((value) => ({ ...value, volume: safe }));
    savePreferences({ ...preferencesRef.current, volume: safe });
  }, [savePreferences]);

  const setPlaybackRate = useCallback((rate: number) => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
    setProgress((value) => ({ ...value, playbackRate: rate }));
  }, []);

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    const next = { ...preferencesRef.current, ...patch };
    if (patch.shuffle !== undefined && patch.shuffle !== preferencesRef.current.shuffle) {
      shuffleBagRef.current = [];
      appendLog("info", `Shuffle ${patch.shuffle ? "enabled" : "disabled"}`);
    }
    setPreferences(next);
    savePreferences(next);
  }, [appendLog, savePreferences]);

  const recordPlay = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track || recordedTrackRef.current === track.id) return;
    recordedTrackRef.current = track.id;
    appendLog("info", `Playback started · ${track.artist} — ${track.title}`);
    void apiFetch("/api/plays", { method: "POST", body: JSON.stringify({ trackId: track.id, seconds: 0 }) })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as { history: PlayHistoryItem };
        setHistory((items) => [data.history, ...items].slice(0, 100));
        setTracks((items) => items.map((item) => item.id === track.id ? { ...item, playCount: item.playCount + 1 } : item));
      })
      .catch(() => undefined);
  }, [appendLog]);

  const toggleFavorite = useCallback(async (trackId: string) => {
    const enabled = !favorites.includes(trackId);
    setFavorites((items) => enabled ? [...items, trackId] : items.filter((id) => id !== trackId));
    const response = await apiFetch(`/api/tracks/${encodeURIComponent(trackId)}/favorite`, {
      method: "POST",
      body: JSON.stringify({ favorite: enabled }),
    });
    if (!response.ok) {
      setFavorites((items) => enabled ? items.filter((id) => id !== trackId) : [...items, trackId]);
      throw new Error(await responseError(response));
    }
  }, [favorites]);

  const upsertTrack = useCallback((track: Track) => {
    setTracks((items) => {
      const exists = items.some((item) => item.id === track.id);
      return exists ? items.map((item) => item.id === track.id ? track : item) : [track, ...items];
    });
    setQueue((items) => items.some((item) => item.id === track.id) ? items : [track, ...items]);
  }, []);

  const deleteTrack = useCallback(async (trackId: string) => {
    const response = await apiFetch(`/api/tracks/${encodeURIComponent(trackId)}`, { method: "DELETE" });
    if (!response.ok) throw new Error(await responseError(response));
    setTracks((items) => items.filter((item) => item.id !== trackId));
    setQueue((items) => items.filter((item) => item.id !== trackId));
    setFavorites((items) => items.filter((id) => id !== trackId));
    if (currentTrackRef.current?.id === trackId) {
      audioRef.current?.pause();
      audioRef.current?.removeAttribute("src");
      setCurrentTrack(null);
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const response = await apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    if (!response.ok) throw new Error(await responseError(response, "Invalid username or password."));
    await refreshLibrary();
  }, [refreshLibrary]);

  const logout = useCallback(async () => {
    audioRef.current?.pause();
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setCurrentTrack(null);
    setTracks([]);
    setQueue([]);
    setHistory([]);
    setFavorites([]);
    setUser(null);
    setStatus("signed-out");
  }, []);

  const sampleDiagnostics = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const buffered = bufferInfo(audio);
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const relevant = resources.filter((entry) => entry.startTime >= sourceStartedRef.current && /\/api\/stream\/|soundhelix/i.test(entry.name));
    const bytes = relevant.reduce((sum, entry) => sum + (entry.transferSize || entry.encodedBodySize || 0), 0);
    const elapsed = relevant.reduce((sum, entry) => sum + entry.duration, 0);
    setStats({
      bufferedAhead: buffered.ahead,
      bufferedTotal: buffered.total,
      bandwidthKbps: elapsed > 0 && bytes > 0 ? (bytes * 8) / elapsed : 0,
      transferBytes: bytes,
      stalls: stallsRef.current,
      longTasks: longTasksRef.current,
      readyState: audio.readyState,
      networkState: audio.networkState,
      droppedFrames: null,
      playbackRate: audio.playbackRate,
      latencyMs: latencyRef.current,
    });
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    let frame = 0;
    let lastProgress = 0;
    let lastStats = 0;
    const tick = (now: number) => {
      const audio = audioRef.current;
      if (audio) {
        if (now - lastProgress > 100) {
          const buffered = bufferInfo(audio);
          setProgress((value) => ({ ...value, currentTime: audio.currentTime, buffered: buffered.ahead }));
          lastProgress = now;
        }
        if (diagnosticsRef.current && now - lastStats > 400) {
          sampleDiagnostics();
          lastStats = now;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, currentTrack?.id, sampleDiagnostics]);

  useEffect(() => {
    if (!diagnosticsActive || isPlaying) return;
    sampleDiagnostics();
    const interval = setInterval(sampleDiagnostics, 400);
    return () => clearInterval(interval);
  }, [diagnosticsActive, isPlaying, currentTrack?.id, sampleDiagnostics]);

  useEffect(() => {
    if (!diagnosticsActive) return;
    let observer: PerformanceObserver | null = null;
    try {
      observer = new PerformanceObserver((list) => {
        longTasksRef.current += list.getEntries().length;
      });
      observer.observe({ type: "longtask", buffered: true });
    } catch {
      observer = null;
    }
    const ping = async () => {
      const started = performance.now();
      try {
        const response = await apiFetch("/api/auth/me", { cache: "no-store" });
        if (response.ok) latencyRef.current = Math.round(performance.now() - started);
      } catch {
        latencyRef.current = null;
      }
    };
    void ping();
    const interval = setInterval(ping, 15000);
    return () => {
      observer?.disconnect();
      clearInterval(interval);
    };
  }, [diagnosticsActive]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: currentTrack.artwork ? [{ src: currentTrack.artwork }] : undefined,
    });
    const actions: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ["play", () => void audioRef.current?.play()],
      ["pause", () => audioRef.current?.pause()],
      ["nexttrack", next],
      ["previoustrack", previous],
      ["seekto", (details) => { if (details.seekTime !== undefined) seek(details.seekTime); }],
    ];
    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some browsers expose Media Session but not every action.
      }
    }
  }, [currentTrack, next, previous, seek]);

  const playerValue = useMemo<PlayerContextValue>(() => ({
    status, user, mode, notice, tracks, queue, favorites, history, preferences, currentTrack,
    isPlaying, isBuffering, playbackError, nativeAlac, login, logout, refreshLibrary, playTrack,
    togglePlayback, next, previous,
    removeFromQueue: (trackId) => setQueue((items) => items.filter((item) => item.id !== trackId)),
    clearQueue: () => setQueue(currentTrack ? [currentTrack] : []),
    toggleFavorite, updatePreferences, upsertTrack, deleteTrack,
  }), [status, user, mode, notice, tracks, queue, favorites, history, preferences, currentTrack, isPlaying, isBuffering, playbackError, nativeAlac, login, logout, refreshLibrary, playTrack, togglePlayback, next, previous, toggleFavorite, updatePreferences, upsertTrack, deleteTrack]);

  const progressValue = useMemo<ProgressContextValue>(() => ({
    ...progress, seek, setVolume, setPlaybackRate,
  }), [progress, seek, setVolume, setPlaybackRate]);

  const statsValue = useMemo<StatsContextValue>(() => ({
    stats, logs, sessionId, diagnosticsActive,
    setDiagnosticsActive: (active) => {
      diagnosticsRef.current = active;
      setDiagnosticsActiveState(active);
      if (active) appendLog("info", "Diagnostics opened · live sampling at 2.5 Hz");
    },
    clearLogs: () => setLogs([]),
  }), [stats, logs, sessionId, diagnosticsActive, appendLog]);

  return (
    <PlayerContext.Provider value={playerValue}>
      <ProgressContext.Provider value={progressValue}>
        <StatsContext.Provider value={statsValue}>
          {children}
          <audio
            ref={audioRef}
            preload="metadata"
            onPlay={() => { setIsPlaying(true); setIsBuffering(false); recordPlay(); }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => { stallsRef.current += 1; setIsBuffering(true); appendLog("warn", "Buffer underrun · waiting for data"); }}
            onStalled={() => { stallsRef.current += 1; appendLog("warn", "Network stream stalled"); }}
            onCanPlay={() => setIsBuffering(false)}
            onPlaying={() => setIsBuffering(false)}
            onLoadedMetadata={(event) => {
              const audio = event.currentTarget;
              setProgress((value) => ({ ...value, duration: Number.isFinite(audio.duration) ? audio.duration : currentTrackRef.current?.duration ?? 0 }));
            }}
            onEnded={() => {
              if (preferencesRef.current.repeat === "one") {
                if (audioRef.current) {
                  audioRef.current.currentTime = 0;
                  void audioRef.current.play();
                }
              } else next();
            }}
            onError={() => {
              if (!currentTrackRef.current) return;
              setPlaybackError("This stream could not be decoded or reached. Check the connection and Modal logs.");
              setIsBuffering(false);
              appendLog("error", `Audio element error code ${audioRef.current?.error?.code ?? "unknown"}`);
            }}
          />
        </StatsContext.Provider>
      </ProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const value = useContext(PlayerContext);
  if (!value) throw new Error("usePlayer must be used inside PlayerProvider");
  return value;
}

export function usePlaybackProgress() {
  const value = useContext(ProgressContext);
  if (!value) throw new Error("usePlaybackProgress must be used inside PlayerProvider");
  return value;
}

export function usePlayerStats() {
  const value = useContext(StatsContext);
  if (!value) throw new Error("usePlayerStats must be used inside PlayerProvider");
  return value;
}
