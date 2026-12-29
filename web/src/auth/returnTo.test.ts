import { describe, expect, it } from "vitest";

import { returnDestination, signInHref } from "./returnTo";

const destinationOf = (href: string) =>
  returnDestination(new URL(href, "https://x.test").searchParams);

describe("returnTo", () => {
  it("comes back to the address it was given, search string included", () => {
    expect(destinationOf(signInHref("/lists/list-1?sort=title&q=a b"))).toBe(
      "/lists/list-1?sort=title&q=a%20b",
    );
  });

  it("falls back to the catalog with no destination", () => {
    expect(destinationOf("/login")).toBe("/");
  });

  it.each([
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example/",
    "/\t/evil.example/",
    "//",
    "/\\",
    "//[",
    "javascript:alert(1)",
    "evil.example",
    "",
  ])("refuses %j as a destination", (next) => {
    expect(destinationOf(`/login?${new URLSearchParams({ next })}`)).toBe("/");
  });
});
