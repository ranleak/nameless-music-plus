export type UserRole = "admin" | "guest";
export type BackendMode = "modal" | "preview";

export interface User {
  id: string;
  username: string;
  role: UserRole;
  active: boolean;
  expiresAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  duration: number;
  codec: string;
  container: string;
  bitrate: number;
  sampleRate: number;
  bitDepth: number | null;
  channels: number;
  fileSize: number;
  artwork: string | null;
  accent: string;
  lossless: boolean;
  source: string;
  playCount: number;
  createdAt: string;
}

export interface PlayHistoryItem {
  id: string;
  trackId: string;
  seconds: number;
  playedAt: string;
}

export interface Preferences {
  volume: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  sort: string;
  view: "list" | "grid";
  verbose: boolean;
}

export interface LibraryPayload {
  tracks: Track[];
  favorites: string[];
  history: PlayHistoryItem[];
  preferences: Partial<Preferences>;
  mode: BackendMode;
  user: User;
  serverTime: string;
  notice?: string;
}

export interface GuestCredential extends User {
  password?: string;
}

export interface PlayerStats {
  bufferedAhead: number;
  bufferedTotal: number;
  bandwidthKbps: number;
  transferBytes: number;
  stalls: number;
  longTasks: number;
  readyState: number;
  networkState: number;
  droppedFrames: null;
  playbackRate: number;
  latencyMs: number | null;
}

export const defaultPreferences: Preferences = {
  volume: 0.82,
  shuffle: false,
  repeat: "off",
  sort: "recent",
  view: "list",
  verbose: false,
};
