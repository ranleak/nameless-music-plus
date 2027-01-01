import { eq } from "drizzle-orm";
import { db } from "@/db";
import { preferences } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  if (usingModal()) return proxyToModal(request, "/preferences");
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const patch = (await request.json()) as Record<string, unknown>;
  const existing = await db.select({ payload: preferences.payload }).from(preferences).where(eq(preferences.userId, user.id)).limit(1);
  const payload = { ...((existing[0]?.payload ?? {}) as Record<string, unknown>), ...patch };
  await db
    .insert(preferences)
    .values({ userId: user.id, payload, updatedAt: new Date() })
    .onConflictDoUpdate({ target: preferences.userId, set: { payload, updatedAt: new Date() } });
  return Response.json({ ok: true });
}
