import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { plays, tracks } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { newId } from "@/lib/server/local";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (usingModal()) return proxyToModal(request, "/plays");
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const body = (await request.json()) as { trackId?: string; seconds?: number };
  if (!body.trackId) return Response.json({ error: "trackId is required." }, { status: 400 });
  const track = (await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.id, body.trackId)).limit(1))[0];
  if (!track) return Response.json({ error: "Track not found." }, { status: 404 });
  const id = newId();
  const playedAt = new Date();
  await db.insert(plays).values({ id, userId: user.id, trackId: body.trackId, seconds: Math.max(0, Math.floor(body.seconds ?? 0)), playedAt });
  await db.update(tracks).set({ playCount: sql`${tracks.playCount} + 1` }).where(eq(tracks.id, body.trackId));
  return Response.json({ ok: true, history: { id, trackId: body.trackId, seconds: Math.max(0, Math.floor(body.seconds ?? 0)), playedAt: playedAt.toISOString() } });
}
