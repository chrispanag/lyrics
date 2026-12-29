function matchPattern(
  pattern: string,
  pathname: string,
): { params: Record<string, string>; rank: number } | null {
  const want = segments(pattern);
  const have = segments(pathname);
  if (want.length !== have.length) return null;

  const params: Record<string, string> = {};
  let rank = 0;
  for (const [index, segment] of want.entries()) {
    const actual = have[index] ?? "";
    if (segment.startsWith(":")) {
      params[segment.slice(1)] = decodeURIComponent(actual);
      rank += 1;
    } else if (segment === actual) {
      rank += 2;
    } else {
      return null;
    }
  }
  return { params, rank };
}

function segments(path: string): string[] {
  return path.split("/").filter(Boolean);
}

export function bestMatch<T extends string>(
  patterns: readonly T[],
  pathname: string,
): { pattern: T; params: Record<string, string> } | null {
  let best: { pattern: T; params: Record<string, string>; rank: number } | null = null;
  for (const pattern of patterns) {
    const match = matchPattern(pattern, pathname);
    if (match && (!best || match.rank > best.rank)) best = { pattern, ...match };
  }
  return best && { pattern: best.pattern, params: best.params };
}
