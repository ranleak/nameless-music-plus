import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const mimeTypes: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const search = new URL(request.url).search;
  if (usingModal()) return proxyToModal(request, `/stream/${encodeURIComponent(id)}${search}`);
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const track = (await db.select().from(tracks).where(eq(tracks.id, id)).limit(1))[0];
  if (!track) return Response.json({ error: "Track not found." }, { status: 404 });
  if (track.streamUrl) return Response.redirect(track.streamUrl, 307);
  if (!track.storageKey) return Response.json({ error: "No audio data is available for this track." }, { status: 404 });

  const info = await stat(track.storageKey);
  const range = request.headers.get("range");
  let start = 0;
  let end = info.size - 1;
  let status = 200;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      if (!match[1] && match[2]) start = Math.max(0, info.size - Number(match[2]));
      else {
        start = Number(match[1]);
        if (match[2]) end = Math.min(info.size - 1, Number(match[2]));
      }
      status = 206;
    }
  }
  if (start >= info.size || end < start) {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
  }
  const headers = new Headers({
    "content-type": mimeTypes[path.extname(track.storageKey).toLowerCase()] ?? "application/octet-stream",
    "content-length": String(end - start + 1),
    "accept-ranges": "bytes",
    "cache-control": "private, no-cache",
    "x-nameless-codec": track.codec,
  });
  if (status === 206) headers.set("content-range", `bytes ${start}-${end}/${info.size}`);
  const stream = Readable.toWeb(createReadStream(track.storageKey, { start, end })) as ReadableStream;
  return new Response(stream as BodyInit, { status, headers });
}
