export async function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) headers.set("content-type", "application/json");
  try {
    const stored = localStorage.getItem("nameless.preferences");
    if (stored && JSON.parse(stored).verbose) headers.set("x-nameless-verbose", "1");
  } catch {
    // Diagnostics are optional and must never block playback.
  }
  return fetch(path, { ...init, headers, credentials: "same-origin" });
}

export async function responseError(response: Response, fallback = "Something went wrong.") {
  const data = (await response.json().catch(() => ({}))) as { error?: string; detail?: string | Array<{ msg?: string }> };
  if (data.error) return data.error;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map((item) => item.msg).filter(Boolean).join(", ") || fallback;
  return fallback;
}
