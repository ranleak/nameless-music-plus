import { getLocalUser } from "@/lib/server/auth";
import { localLibrary } from "@/lib/server/local";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (usingModal()) return proxyToModal(request, "/library");
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  return Response.json(await localLibrary(user), { headers: { "x-nameless-backend": "preview" } });
}
