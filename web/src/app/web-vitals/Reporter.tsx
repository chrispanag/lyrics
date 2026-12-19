"use client";

import { useReportWebVitals } from "next/web-vitals";

// Send only measurements and a route category. Avoid raw URLs, Web Vitals
// entries (which can include page text), identifying cookies and referrers.
const report: Parameters<typeof useReportWebVitals>[0] = ({ name, value }) => {
  const path = location.pathname;
  const page =
    path === "/"
      ? "catalog"
      : /^\/songs\/[^/]+$/.test(path) && path !== "/songs/new"
        ? "song"
        : "other";
  void fetch("/web-vitals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
    body: JSON.stringify({ page, name, value }),
  }).catch(() => {
    // Best effort, including when a tab closes offline.
  });
};

export default function Reporter() {
  useReportWebVitals(report);
  return null;
}
