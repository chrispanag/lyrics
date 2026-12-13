export function GET() {
  return new Response(
    "# 404 — Page not found\n\nNo page exists at this address. Try the [Songfolio catalog](/) or the [API documentation](/developers).\n",
    {
      status: 404,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        Vary: "Accept",
        "Cache-Control": "no-store",
      },
    },
  );
}
