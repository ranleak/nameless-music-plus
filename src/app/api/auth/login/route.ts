import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createLocalSession, publicUser, setModalSession, verifyPassword } from "@/lib/server/auth";
import { ensurePreviewData } from "@/lib/server/local";
import { modalFetch, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string };
  const username = body.username?.trim().toLowerCase() ?? "";
  const password = body.password ?? "";
  if (!username || !password) return Response.json({ error: "Enter your username and password." }, { status: 400 });

  if (usingModal()) {
    try {
      const upstream = await modalFetch("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await upstream.json()) as { token?: string; user?: unknown; error?: string; detail?: string };
      if (!upstream.ok || !data.token) {
        return Response.json({ error: data.error ?? data.detail ?? "Invalid username or password." }, { status: upstream.ok ? 502 : upstream.status });
      }
      await setModalSession(data.token);
      return Response.json({ user: data.user, mode: "modal" });
    } catch {
      return Response.json({ error: "The Modal backend could not be reached." }, { status: 502 });
    }
  }

  await ensurePreviewData();
  const row = (await db.select().from(users).where(eq(users.username, username)).limit(1))[0];
  if (!row || !row.active || (row.expiresAt && row.expiresAt.getTime() <= Date.now()) || !verifyPassword(password, row.passwordHash)) {
    return Response.json({ error: "Invalid username or password." }, { status: 401 });
  }
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, row.id));
  row.lastLoginAt = new Date();
  await createLocalSession(row.id);
  return Response.json({ user: publicUser(row), mode: "preview" });
}
