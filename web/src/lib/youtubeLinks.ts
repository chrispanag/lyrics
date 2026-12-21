/**
 * The canonical watch link for a stored video id, written once for the app and
 * the JSON-LD. The id is encoded so the destination always stays on YouTube.
 */
export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/** The player for a stored video id, from the no-cookie host, playing at once. */
export function embedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1`;
}
