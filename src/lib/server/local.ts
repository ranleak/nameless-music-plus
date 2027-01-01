import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { favorites, plays, preferences, tracks, users } from "@/db/schema";
import { demoTracks } from "@/lib/demo-data";
import type { LibraryPayload, PlayHistoryItem, Track, User } from "@/lib/types";
import { hashPassword, publicUser } from "./auth";

const globalForPreview = globalThis as typeof globalThis & { __namelessPreviewReady?: Promise<void> };

async function initializePreview() {
  const adminName = (process.env.ADMIN_USERNAME ?? "admin").toLowerCase();
  await db
    .insert(users)
    .values({
      id: "preview-admin",
      username: adminName,
      passwordHash: hashPassword(process.env.ADMIN_PASSWORD ?? "nameless"),
      role: "admin",
    })
    .onConflictDoNothing();
  await db.insert(tracks).values(demoTracks).onConflictDoNothing();
}

export async function ensurePreviewData() {
  if (!globalForPreview.__namelessPreviewReady) {
    globalForPreview.__namelessPreviewReady = initializePreview().catch((error) => {
      globalForPreview.__namelessPreviewReady = undefined;
      throw error;
    });
  }
  return globalForPreview.__namelessPreviewReady;
}

export function serializeTrack(row: typeof tracks.$inferSelect): Track {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    genre: row.genre,
    year: row.year,
    duration: row.duration,
    codec: row.codec,
    container: row.container,
    bitrate: row.bitrate,
    sampleRate: row.sampleRate,
    bitDepth: row.bitDepth,
    channels: row.channels,
    fileSize: Number(row.fileSize),
    artwork: row.artwork,
    accent: row.accent,
    lossless: row.lossless,
    source: row.source,
    playCount: row.playCount,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function localLibrary(user: User): Promise<LibraryPayload> {
  await ensurePreviewData();
  const [trackRows, favoriteRows, playRows, preferenceRows] = await Promise.all([
    db.select().from(tracks).orderBy(desc(tracks.createdAt)),
    db.select().from(favorites).where(eq(favorites.userId, user.id)),
    db.select().from(plays).where(eq(plays.userId, user.id)).orderBy(desc(plays.playedAt)).limit(100),
    db.select().from(preferences).where(eq(preferences.userId, user.id)).limit(1),
  ]);
  const history: PlayHistoryItem[] = playRows.map((row) => ({
    id: row.id,
    trackId: row.trackId,
    seconds: row.seconds,
    playedAt: row.playedAt.toISOString(),
  }));
  return {
    tracks: trackRows.map(serializeTrack),
    favorites: favoriteRows.map((row) => row.trackId),
    history,
    preferences: (preferenceRows[0]?.payload ?? {}) as LibraryPayload["preferences"],
    mode: "preview",
    user,
    serverTime: new Date().toISOString(),
    notice: "Local preview adapter: external SoundHelix streams and temporary original-file uploads. Configure Modal for persistent ALAC/AAC conversion and storage.",
  };
}

export function newId() {
  return randomUUID();
}
