import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getLocalUser, publicUser } from "@/lib/server/auth";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

async function authorize() {
  const user = await getLocalUser();
  if (!user) return { error: Response.json({ error: "Authentication required." }, { status: 401 }) };
  if (user.role !== "admin") return { error: Response.json({ error: "Administrator access required." }, { status: 403 }) };
  return { user };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/guests/${encodeURIComponent(id)}`);
  const auth = await authorize();
  if (auth.error) return auth.error;
  const body = (await request.json()) as { active?: boolean; expiresDays?: number };
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || target.role === "admin") return Response.json({ error: "Guest not found." }, { status: 404 });
  const updated = await db
    .update(users)
    .set({
      ...(typeof body.active === "boolean" ? { active: body.active } : {}),
      ...(typeof body.expiresDays === "number"
        ? { expiresAt: body.expiresDays > 0 ? new Date(Date.now() + body.expiresDays * 86400000) : null }
        : {}),
    })
    .where(eq(users.id, id))
    .returning();
  return Response.json({ guest: publicUser(updated[0]) });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/guests/${encodeURIComponent(id)}`);
  const auth = await authorize();
  if (auth.error) return auth.error;
  const target = (await db.select({ role: users.role }).from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || target.role === "admin") return Response.json({ error: "Guest not found." }, { status: 404 });
  await db.delete(users).where(eq(users.id, id));
  return Response.json({ ok: true });
}
