import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { getLocalUser } from "@/lib/server/auth";
import { newId, serializeTrack } from "@/lib/server/local";
import { proxyToModal, usingModal } from "@/lib/server/modal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const losslessExtensions = new Set([".flac", ".wav", ".aif", ".aiff", ".ape", ".alac", ".dsf", ".dff"]);

export async function POST(request: Request) {
  if (usingModal()) return proxyToModal(request, "/upload");
  const user = await getLocalUser();
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Only the administrator can import music." }, { status: 403 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose an audio file." }, { status: 400 });
  if (file.size > 256 * 1024 * 1024) return Response.json({ error: "The preview adapter accepts files up to 256 MB. Modal accepts larger imports." }, { status: 413 });
  const extension = path.extname(file.name).toLowerCase();
  const id = newId();
  const directory = path.join("/tmp", "nameless-music");
  await mkdir(directory, { recursive: true });
  const storageKey = path.join(directory, `${id}${extension}`);
  await writeFile(storageKey, Buffer.from(await file.arrayBuffer()));
  const rawName = file.name.slice(0, -extension.length);
  const [possibleArtist, ...titleParts] = rawName.split(" - ");
  const title = String(form.get("title") || (titleParts.length ? titleParts.join(" - ") : rawName));
  const artist = String(form.get("artist") || (titleParts.length ? possibleArtist : "Unknown Artist"));
  const codec = extension === ".flac" ? "FLAC" : extension === ".wav" ? "PCM" : extension.replace(".", "").toUpperCase() || "UNKNOWN";
  const inserted = await db
    .insert(tracks)
    .values({
      id,
      title,
      artist,
      album: String(form.get("album") || "Singles"),
      genre: String(form.get("genre") || "Unclassified"),
      duration: Number(form.get("duration")) || 0,
      codec,
      container: extension.replace(".", "").toUpperCase(),
      fileSize: file.size,
      storageKey,
      lossless: losslessExtensions.has(extension),
      source: "preview-upload",
      accent: ["#fa3155", "#7c5cff", "#00a889", "#3478f6"][Math.floor(Math.random() * 4)],
    })
    .returning();
  return Response.json(
    {
      track: serializeTrack(inserted[0]),
      mode: "preview",
      warning: "Preview import stored the original file temporarily. Modal performs the required ALAC or 512 kbps M4A conversion.",
    },
    { status: 201 },
  );
}
