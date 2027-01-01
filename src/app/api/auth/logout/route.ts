import { cookies } from "next/headers";
import { clearLocalSession, SESSION_COOKIE } from "@/lib/server/auth";
import { modalFetch, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function POST() {
  if (usingModal()) {
    try {
      await modalFetch("/auth/logout", { method: "POST" });
    } catch {
      // The local cookie must still be removed if Modal is unavailable.
    }
    (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, expires: new Date(0), path: "/" });
  } else {
    await clearLocalSession();
  }
  return Response.json({ ok: true });
}
