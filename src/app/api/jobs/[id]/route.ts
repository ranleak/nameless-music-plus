import { proxyToModal, usingModal } from "@/lib/server/modal";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (usingModal()) return proxyToModal(request, `/jobs/${encodeURIComponent(id)}`);
  return Response.json({ error: "Import jobs are only used by the Modal backend." }, { status: 404 });
}
