import { getLocalUser } from "@/lib/server/auth";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (usingModal()) return proxyToModal(request, "/auth/me");
  const user = await getLocalUser();
  if (!user) return Response.json({ user: null }, { status: 401 });
  return Response.json({ user, mode: "preview" });
}
