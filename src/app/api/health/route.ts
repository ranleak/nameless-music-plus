import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const modalUrl = process.env.MODAL_API_URL?.replace(/\/$/, "");
  if (modalUrl) {
    try {
      const upstream = await fetch(`${modalUrl}/health`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) throw new Error("Modal health check failed");
      const data = (await upstream.json()) as Record<string, unknown>;
      return Response.json({ ok: true, frontend: true, ...data });
    } catch {
      return Response.json({ ok: false, frontend: true, backend: "modal" }, { status: 500 });
    }
  }
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, frontend: true, backend: "preview" });
  } catch {
    return Response.json({ ok: false, frontend: true, backend: "preview" }, { status: 500 });
  }
}
