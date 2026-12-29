const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const VIDEO_HOSTS = new Set([
  "youtu.be",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
]);

const VIDEO_PATHS = new Set(["embed", "v", "shorts", "live"]);

export function extractVideoId(raw: string): string | null {
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (VIDEO_ID.test(trimmed)) return trimmed;

  if (trimmed.startsWith("//")) trimmed = `https:${trimmed}`;
  else if (!trimmed.includes("//")) trimmed = `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "");
  if (!VIDEO_HOSTS.has(host)) return null;

  if (host === "youtu.be") {
    const id = trimSlashes(url.pathname);
    return VIDEO_ID.test(id) ? id : null;
  }

  const v = url.searchParams.get("v");
  if (v && VIDEO_ID.test(v)) return v;

  const [shape, id, ...extra] = trimSlashes(url.pathname).split("/");
  if (extra.length > 0 || !shape || !id) return null;
  return VIDEO_PATHS.has(shape) && VIDEO_ID.test(id) ? id : null;
}

function trimSlashes(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}
