import { createServer, request } from "node:http";
import { spawn } from "node:child_process";

// Mirror production's same-origin API routing with a deterministic guest catalog.
const songs = Array.from({ length: 20 }, (_, i) => ({
  id: String(i + 1),
  slug: `song-${i + 1}`,
  title: i ? `Τραγούδι ${i}` : "Melody",
  lyrics: "First line\nSecond line",
  language: "el",
  genres: [],
  recordings: [],
  credits: [],
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
  popularity: {
    anonymous_clicks: 0,
    authenticated_clicks: 0,
    list_adds: 0,
    list_users: 0,
    score: 0,
  },
}));
const origin = "http://127.0.0.1:4197";
const server = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, origin);
  if (!pathname.startsWith("/api/")) {
    const upstream = request(
      {
        hostname: "127.0.0.1",
        port: 4198,
        path: req.url,
        headers: req.headers,
        method: req.method,
      },
      (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      },
    );
    upstream.on("error", () => {
      res.writeHead(503).end();
    });
    req.pipe(upstream);
    return;
  }
  const data =
    pathname === "/api/v1/songs" ? (searchParams.has("q") ? songs.slice(0, 1) : songs) : [];
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify(
      pathname === "/api/v1/songs/song-1"
        ? songs[0]
        : { data, meta: { total: data.length, limit: 20, offset: 0 } },
    ),
  );
});
server.listen(4197, "127.0.0.1", () => {
  const child = spawn(process.execPath, ["server.mjs", "-H", "127.0.0.1", "-p", "4198"], {
    stdio: "inherit",
    env: { ...process.env, API_ORIGIN: origin },
  });
  child.on("exit", () => server.close());
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill());
});
