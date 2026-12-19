import { sampleRate } from "./sample";

// Only accept small same-origin reports. Discard arbitrary fields before
// logging and keep the number of possible labels bounded.
export async function POST(request: Request) {
  if (!sampleRate()) return new Response(null, { status: 404 });
  const size = Number(request.headers.get("content-length"));
  if (
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    request.headers.get("content-type") !== "application/json" ||
    !(size > 0 && size <= 256)
  )
    return new Response(null, { status: 400 });
  const data = await request.json().catch(() => null);
  const { page, name, value } = data ?? {};
  if (
    !["catalog", "song", "other"].includes(page) ||
    !["TTFB", "FCP", "LCP", "INP", "CLS"].includes(name) ||
    !Number.isFinite(value) ||
    value < 0
  )
    return new Response(null, { status: 400 });
  process.stdout.write(`${JSON.stringify({ event: "web_vital", page, name, value })}\n`);
  return new Response(null, { status: 204 });
}
