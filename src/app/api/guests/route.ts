import { randomBytes } from "node:crypto";
import { desc, ne } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getLocalUser, hashPassword, publicUser } from "@/lib/server/auth";
import { newId } from "@/lib/server/local";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (usingModal()) return proxyToModal(request, "/guests");
  const admin = await getLocalUser();
  if (!admin) return Response.json({ error: "Authentication required." }, { status: 401 });
  if (admin.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });
  const rows = await db.select().from(users).where(ne(users.role, "admin")).orderBy(desc(users.createdAt));
  return Response.json({ guests: rows.map(publicUser) });
}

export async function POST(request: Request) {
  if (usingModal()) return proxyToModal(request, "/guests");
  const admin = await getLocalUser();
  if (!admin) return Response.json({ error: "Authentication required." }, { status: 401 });
  if (admin.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });
  const body = (await request.json()) as { username?: string; password?: string; expiresDays?: number };
  const username = body.username?.trim().toLowerCase() ?? "";
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return Response.json({ error: "Use 3–32 lowercase letters, numbers, dots, dashes, or underscores." }, { status: 400 });
  }
  const password = body.password || `nm-${randomBytes(9).toString("base64url")}`;
  if (password.length < 10) return Response.json({ error: "Guest passwords must contain at least 10 characters." }, { status: 400 });
  const expiresDays = Math.max(0, Math.min(3650, Math.floor(body.expiresDays ?? 0)));
  const row: typeof users.$inferInsert = {
    id: newId(),
    username,
    passwordHash: hashPassword(password),
    role: "guest",
    expiresAt: expiresDays ? new Date(Date.now() + expiresDays * 86400000) : null,
  };
  try {
    const inserted = await db.insert(users).values(row).returning();
    return Response.json({ guest: { ...publicUser(inserted[0]), password } }, { status: 201 });
  } catch {
    return Response.json({ error: "That username is already in use." }, { status: 409 });
  }
}
