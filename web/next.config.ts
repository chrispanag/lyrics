import type { NextConfig } from "next";

// Also used by the static asset handler in server.mjs.
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nothing needs to frame the app, so allowing it would only enable clickjacking.
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  // Off at the source: `headers()` can add a header but not remove one.
  poweredByHeader: false,

  // TypeScript 7 ships `tsc` and no compiler API, so `next build` has to check
  // types through the CLI. This is the default already, but an experimental
  // one, and with it off the build demands TypeScript 6.
  experimental: { useTypeScriptCli: true },

  // Without this `make mobile` serves a blank page: next dev answers the LAN
  // address's `/_next/*` chunk requests 403. Hostnames only (no scheme/port),
  // `*` is one segment; 172.* is wider than RFC 1918 since there are no ranges.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],

  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
      // public/ is served `max-age=0`; these rarely change and can be a day stale.
      {
        source:
          "/:file(favicon.ico|favicon.svg|apple-touch-icon.png|icon-192.png|icon-512.png|icon-512-maskable.png|og-card.png|manifest.json|llms.txt)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },

  // A real 307 for /admin on a document load. The page's own `redirect()` sits
  // under `RequireAdmin`, which a server never opens, so it answered 200.
  // Not permanent: the tab order may change. The first tab written out rather
  // than imported: the server reads this file at run time, and the Docker
  // runtime image carries it without `src/`. nextConfig.test.ts holds it to
  // `ADMIN_TABS[0]`.
  async redirects() {
    return [{ source: "/admin", destination: "/admin/users", permanent: false }];
  },

  // Same-origin /api proxy for `make mobile`. Development only: in production
  // the ingress routes /api to Go first, and an ungated rewrite would silently
  // start serving /api if that rule were ever dropped.
  async rewrites() {
    // Explicit Markdown first. Browser navigation, wildcards, q=0 and RSC
    // requests keep their ordinary routes. Only unmatched paths reach fallback.
    const has = [
      {
        type: "header" as const,
        key: "accept",
        value: String.raw`(?=\s*[tT][eE][xX][tT]/[mM][aA][rR][kK][dD][oO][wW][nN]\s*(?:[,;]|$))(?![^,]*;\s*[qQ]=0(?:\.0*)?\s*(?:[,;]|$)).*`,
      },
    ];
    return {
      beforeFiles: [{ source: "/", has, destination: "/markdown/catalog" }],
      afterFiles:
        process.env.NODE_ENV === "development"
          ? [
              {
                source: "/api/:path*",
                destination: `${process.env.API_ORIGIN || "http://localhost:8080"}/api/:path*`,
              },
            ]
          : [],
      fallback: [{ source: "/:path*", has, destination: "/markdown/missing" }],
    };
  },
};

export default nextConfig;
