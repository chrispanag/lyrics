// Production only. Serve build-time Brotli variants for immutable JS and CSS.
// Next still handles all documents, ranges, missing files, gzip and identity.
import { readFile, readdir, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { securityHeaders } from "./next.config.ts";

process.env.NODE_ENV = "production";
const { default: next } = await import("next");
const { values } = parseArgs({
  options: {
    hostname: { type: "string", short: "H" },
    port: { type: "string", short: "p", default: process.env.PORT ?? "3000" },
  },
});
const port = Number(values.port);
const { hostname } = values;

// Only filenames emitted by this build become lookup keys. Never open a file
// supplied by a request. The small compressed set stays in memory.
const assets = new Map();
// A plain next build can still run with Next's normal compression.
const files = await readdir(".next/precompressed").catch((error) => {
  if (error.code === "ENOENT") return [];
  throw error;
});
for (const name of files) {
  if (!/^[\w.-]+\.(js|css)$/.test(name)) continue;
  const [body, { mtimeMs }] = await Promise.all([
    readFile(`.next/precompressed/${name}`),
    stat(`.next/static/chunks/${name}`),
  ]);
  const type = name.endsWith(".js") ? "application/javascript" : "text/css";
  assets.set(`/_next/static/chunks/${name}`, {
    body,
    type,
    // HTTP dates have whole-second precision.
    modified: Math.floor(mtimeMs / 1000) * 1000,
    lastModified: new Date(mtimeMs).toUTCString(),
    etag: `W/"${name}-br"`,
  });
}

const headers = Object.fromEntries(securityHeaders.map(({ key, value }) => [key, value]));
const app = next({ dev: false, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();
const server = createServer((req, res) => {
  const asset = assets.get(req.url.split("?", 1)[0]);
  if (
    !asset ||
    (req.method !== "GET" && req.method !== "HEAD") ||
    req.headers.range ||
    !req.headers["accept-encoding"]
      ?.split(",")
      .some((coding) => /^br(?:\s*;\s*q=1(?:\.0{0,3})?)?$/i.test(coding.trim()))
  ) {
    return handle(req, res).catch(() => {
      if (res.headersSent) return res.destroy();
      res.writeHead(500);
      res.end();
    });
  }

  const { body, type, etag, modified } = asset;
  // If-Match uses strong comparison. Our weak ETag can only satisfy "*".
  // Each ETag condition takes precedence over its corresponding date.
  const match = req.headers["if-match"];
  const unmodifiedSince = req.headers["if-unmodified-since"];
  if (
    match !== undefined
      ? match.trim() !== "*"
      : unmodifiedSince && modified > Date.parse(unmodifiedSince)
  ) {
    res.writeHead(412, { ...headers, "Cache-Control": "no-store" });
    return res.end();
  }
  const shared = {
    ...headers,
    "Cache-Control": "public, max-age=31536000, immutable",
    Vary: "Accept-Encoding",
    ETag: etag,
    "Last-Modified": asset.lastModified,
  };
  const noneMatch = req.headers["if-none-match"];
  const modifiedSince = req.headers["if-modified-since"];
  const cached =
    noneMatch !== undefined
      ? noneMatch.split(",").some((tag) => {
          const value = tag.trim();
          return value === "*" || value === etag || `W/${value}` === etag;
        })
      : modifiedSince && modified <= Date.parse(modifiedSince);
  if (cached) {
    res.writeHead(304, shared);
    return res.end();
  }
  res.writeHead(200, {
    ...shared,
    "Content-Type": `${type}; charset=utf-8`,
    "Content-Encoding": "br",
    "Content-Length": body.length,
  });
  res.end(req.method === "HEAD" ? undefined : body);
});
// An unspecified host lets Node listen on both IPv6 and IPv4 where supported.
server.listen(port, hostname, () => {
  const { address, family, port } = server.address();
  process.stdout.write(`Listening on ${family === "IPv6" ? `[${address}]` : address}:${port}\n`);
});
function stop() {
  server.close(() => app.close());
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
