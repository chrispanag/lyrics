import type { NextConfig } from "next";

export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,

  experimental: { useTypeScriptCli: true },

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
      {
        source:
          "/:file(favicon.ico|favicon.svg|apple-touch-icon.png|icon-192.png|icon-512.png|icon-512-maskable.png|og-card.png|manifest.json|llms.txt)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },

  async redirects() {
    return [{ source: "/admin", destination: "/admin/users", permanent: false }];
  },

  async rewrites() {
    const origin = process.env.API_ORIGIN?.trim().replace(/\/+$/, "") || "http://localhost:8080";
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
          ? [{ source: "/api/:path*", destination: `${origin}/api/:path*` }]
          : [],
      fallback: [{ source: "/:path*", has, destination: "/markdown/missing" }],
    };
  },
};

export default nextConfig;
