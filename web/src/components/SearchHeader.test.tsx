import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { SearchHeader } from "./SearchHeader";

describe("SearchHeader", () => {
  const field = () => screen.getByLabelText("Search songs");
  const box = () => field().parentElement!;
  const row = () => box().parentElement!;

  const header = (trailing?: ReactNode) => (
    <SearchHeader trailing={trailing}>
      <input aria-label="Search songs" />
    </SearchHeader>
  );

  it("leaves the field the whole row when nothing sits beside it", () => {
    render(header());

    expect(row().lastElementChild).toBe(box());
    expect(box()).toHaveClass("min-w-0", "flex-1");
  });

  it("gives a control beside the field a place of its own in the same row", () => {
    render(header(<button type="button">Filters</button>));

    expect(row().lastElementChild).not.toBe(box());
    expect(box()).toHaveClass("min-w-0", "flex-1");
    expect(screen.getByRole("button", { name: "Filters" }).parentElement).toHaveClass("shrink-0");
  });
});
