import { unlink } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { serializeTrack } from "@/lib/server/local";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

async function adminOnly() {
  const user = await getLocalUser();
  if (!user) return { response: Response.json({ error: "Authentication required." }, { status: 401 }) };
  if (user.role !== "admin") return { response: Response.json({ error: "Administrator access required." }, { status: 403 }) };
  return { user };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/tracks/${encodeURIComponent(id)}`);
  const auth = await adminOnly();
  if (auth.response) return auth.response;
  const body = (await request.json()) as { title?: string; artist?: string; album?: string; genre?: string; year?: number | null };
  const values = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));
  if (!Object.keys(values).length) return Response.json({ error: "No metadata changes supplied." }, { status: 400 });
  const updated = await db.update(tracks).set({ ...values, updatedAt: new Date() }).where(eq(tracks.id, id)).returning();
  if (!updated[0]) return Response.json({ error: "Track not found." }, { status: 404 });
  return Response.json({ track: serializeTrack(updated[0]) });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/tracks/${encodeURIComponent(id)}`);
  const auth = await adminOnly();
  if (auth.response) return auth.response;
  const track = (await db.select().from(tracks).where(eq(tracks.id, id)).limit(1))[0];
  if (!track) return Response.json({ error: "Track not found." }, { status: 404 });
  await db.delete(tracks).where(eq(tracks.id, id));
  if (track.storageKey?.startsWith("/tmp/nameless-music/")) await unlink(track.storageKey).catch(() => undefined);
  return Response.json({ ok: true });
}
