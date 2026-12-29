import { useCurrentHref } from "@/lib/navigation";

const NEXT = "next";

export function signInHref(here: string): string {
  return `/login?${new URLSearchParams({ [NEXT]: here })}`;
}

export function useSignInHref(): string {
  return signInHref(useCurrentHref());
}

export function returnDestination(params: Pick<URLSearchParams, "get">): string {
  const raw = params.get(NEXT);
  if (!raw?.startsWith("/")) return "/";

  const origin = "https://app.invalid";
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return "/";
  }
  if (url.origin !== origin) return "/";
  return url.pathname + url.search + url.hash;
}
