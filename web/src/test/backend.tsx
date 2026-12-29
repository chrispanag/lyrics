import { vi } from "vitest";

import type { NavigationBackend } from "@/lib/navigation";

export function recordingBackend({ pathname = "/", search = "" } = {}) {
  return {
    pathname,
    searchParams: new URLSearchParams(search),
    params: {},
    push: () => {},
    replace: () => {},
    back: () => {},
    refresh: () => {},
    liveHref: () => (search ? `${pathname}?${search}` : pathname),
    writeSearch: () => {},
    prefetch: vi.fn<(href: string) => void>(),
    Link: ({ href, replace: _replace, prefetch: _prefetch, ...rest }) => (
      <a href={href} {...rest} />
    ),
  } satisfies NavigationBackend;
}
