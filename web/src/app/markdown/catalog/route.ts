import { apiFetch, guestRead, toQuery } from "@/api/client";
import { catalogView } from "@/lib/browse";
import { songHref } from "@/lib/listContext";
import { SITE_ORIGIN, SITE_SUMMARY } from "@/lib/site";
import type { ListResponse, Song } from "@/lib/types";

export async function GET(request: Request) {
  const { filters } = catalogView(new URL(request.url).searchParams);
  const path = `/api/v1/songs${toQuery({ ...filters })}`;
  const lines = [
    "# Songfolio",
    "",
    SITE_SUMMARY,
    "",
    "Search by title, lyrics or artist. Try [θάλασσα](/?q=θάλασσα). Public catalog reads are free and require no API key.",
    "",
    "[API documentation](/developers) · [OpenAPI](/openapi.json) · [Agent guide](/llms.txt) · [Sitemap](/sitemap.xml)",
    "",
  ];
  try {
    const { data, meta } = await apiFetch<ListResponse<Song>>(path, guestRead());
    lines.push(`## Songs (${meta.total})`, "");
    for (const song of data) {
      const title = song.title.replace(/\s+/g, " ").replace(/[\\[\]<>*_`]/g, "\\$&");
      lines.push(`- [${title}](${SITE_ORIGIN}${songHref(song)})`);
    }
  } catch {
    lines.push("Song results are temporarily unavailable.");
  }
  lines.push("", `[Read these results as JSON](${path})`, "");
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": "no-store",
    },
  });
}
