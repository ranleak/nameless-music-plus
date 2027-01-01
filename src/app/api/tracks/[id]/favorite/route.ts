import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { favorites } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/tracks/${encodeURIComponent(id)}/favorite`);
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const body = (await request.json()) as { favorite: boolean };
  if (body.favorite) {
    await db.insert(favorites).values({ userId: user.id, trackId: id }).onConflictDoNothing();
  } else {
    await db.delete(favorites).where(and(eq(favorites.userId, user.id), eq(favorites.trackId, id)));
  }
  return Response.json({ ok: true, favorite: body.favorite });
}
