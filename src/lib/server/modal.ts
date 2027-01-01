import { getRequestToken } from "./auth";

const baseUrl = process.env.MODAL_API_URL?.replace(/\/$/, "");

export function usingModal() {
  return Boolean(baseUrl);
}

export async function modalFetch(path: string, init: RequestInit = {}) {
  if (!baseUrl) throw new Error("MODAL_API_URL is not configured");
  const token = await getRequestToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  headers.set("x-nameless-client", "nextjs");
  return fetch(`${baseUrl}${path}`, { ...init, headers, cache: "no-store" });
}

export async function proxyToModal(request: Request, path: string) {
  const method = request.method;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  const range = request.headers.get("range");
  const verbose = request.headers.get("x-nameless-verbose");
  if (contentType) headers.set("content-type", contentType);
  if (range) headers.set("range", range);
  if (verbose) headers.set("x-nameless-verbose", verbose);
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    const upstream = await modalFetch(path, { method, headers, body });
    const responseHeaders = new Headers();
    for (const name of [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges",
      "cache-control",
      "etag",
      "last-modified",
      "x-nameless-codec",
      "x-nameless-transcoded",
    ]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set("x-nameless-backend", "modal");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "Modal backend is unreachable. Check MODAL_API_URL and deployment status." }, { status: 502 });
  }
}
