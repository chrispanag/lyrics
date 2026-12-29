import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function dynamicRoutes(dir: string, at = ""): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const route = /^[@(]/.test(entry.name) ? at : `${at}/${entry.name}`;
      const nested = dynamicRoutes(path.join(dir, entry.name), route);
      return entry.name.startsWith("[") ? [route, ...nested] : nested;
    });
}

describe("the reader's routes", () => {
  it("give each route's dynamic segment a name no other route uses", () => {
    const routes = new Set(dynamicRoutes(import.meta.dirname));
    const names = [...routes].map((route) =>
      route.slice(route.lastIndexOf("/") + 1).replace(/^\[{1,2}(?:\.{3})?|\]{1,2}$/g, ""),
    );

    expect(routes).toContain("/lists/[listId]");
    expect(names).toEqual([...new Set(names)]);
  });
});
