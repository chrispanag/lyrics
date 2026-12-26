// Bump when changing the reader. A waiting worker replaces the previous
// version after its tabs close, keeping the HTML, CSS and JS together.
const prefix = "songfolio-reader-";
const version = `${prefix}9`;
const reader = "/offline.html";
const files = [
  reader,
  "/offline.css",
  "/offline.js",
  "/offline.el.js",
  "/offline.en.js",
  "/list-cache.js",
  "/offline.notes.js",
];

self.addEventListener("install", (event) => {
  // Where supported, skip worker dispatch altogether for Next chunks,
  // fonts and API traffic. The fetch handler also ignores these paths.
  if (event.addRoutes) {
    event.waitUntil(
      event
        .addRoutes({
          condition: { or: [{ urlPattern: "/_next/*" }, { urlPattern: "/api/*" }] },
          source: "network",
        })
        .catch(() => undefined),
    );
  }
  event.waitUntil(
    caches
      .open(version)
      .then((cache) =>
        cache.addAll(
          files.map((file) => new Request(file, { cache: "reload", credentials: "omit" })),
        ),
      ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.registration.navigationPreload?.enable();
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function navigate(event, fallback) {
  try {
    return (await event.preloadResponse) ?? (await fetch(event.request));
  } catch {
    return (await caches.match(fallback, { cacheName: version })) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // Never put documents from Next, account data or API responses in Cache Storage.
  if (request.mode === "navigate" && request.destination === "document") {
    event.respondWith(navigate(event, reader));
  } else if (files.includes(url.pathname)) {
    event.respondWith(
      caches.match(url.pathname, { cacheName: version }).then((hit) => hit ?? fetch(request)),
    );
  }
});
