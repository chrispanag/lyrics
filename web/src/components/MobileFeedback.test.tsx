import { fireEvent, screen, within } from "@testing-library/react";
import { ChevronRight, MicVocal, Music2, PenLine, Users } from "lucide-react";
import { useState } from "react";
import { expect, it, onTestFinished, vi } from "vitest";

import { renderWithProviders } from "@/test/render";
import { Layout } from "./Layout";
import { SearchField } from "./SearchField";

function watchIcon(control: HTMLElement, selector = "svg") {
  const animate = vi.fn();
  Object.assign(control.querySelector(selector) as SVGElement, { animate });
  return animate;
}

function enableTouch() {
  const matchMedia = window.matchMedia;
  window.matchMedia = (query) => ({
    ...matchMedia(query),
    matches: query === "(hover: none) and (prefers-reduced-motion: no-preference)",
  });
  onTestFinished(() => {
    window.matchMedia = matchMedia;
  });
}

it("releases the tab on scroll cancellation and only animates completed taps", () => {
  renderWithProviders(<Layout />);
  const bar = screen.getByRole("navigation", { name: "Navigation" });
  const tab = within(bar).getByRole("link", { name: "Browse" });
  const animate = watchIcon(tab);
  const finger = { pointerType: "touch", isPrimary: true };
  enableTouch();
  fireEvent.pointerDown(tab, finger);
  expect(tab).toHaveAttribute("data-touch-press");
  fireEvent.pointerCancel(tab, finger);
  expect(tab).not.toHaveAttribute("data-touch-press");
  expect(animate).not.toHaveBeenCalled();

  fireEvent.pointerDown(tab, finger);
  fireEvent.pointerUp(tab, finger);
  expect(tab).not.toHaveAttribute("data-touch-press");
  fireEvent.click(tab, { detail: 1 });
  fireEvent.click(tab, { detail: 2 });
  expect(animate).toHaveBeenCalledTimes(2);
});

it("skips animation for keyboard clicks and devices outside the touch motion query", () => {
  renderWithProviders(<Layout />);
  const bar = screen.getByRole("navigation", { name: "Navigation" });
  const tab = within(bar).getByRole("link", { name: "Browse" });
  const animate = watchIcon(tab);
  fireEvent.click(tab, { detail: 1 });
  enableTouch();
  fireEvent.click(tab, { detail: 0 });
  expect(animate).not.toHaveBeenCalled();
});

it("clears immediately while the cross finishes its fade", () => {
  function Search() {
    const [value, setValue] = useState("Melody");
    return <SearchField value={value} onChange={setValue} />;
  }
  renderWithProviders(
    <Layout>
      <Search />
    </Layout>,
  );
  const button = screen.getByRole("button", { name: /clear search/i });
  const animate = watchIcon(button);
  enableTouch();
  fireEvent.click(button, { detail: 1 });
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(button).toBeDisabled();
  expect(animate).toHaveBeenCalledWith(
    expect.objectContaining({ opacity: [1, 0] }),
    expect.objectContaining({ duration: 200 }),
  );
});

it.each([Users, MicVocal, Music2, PenLine])(
  "animates both the catalog icon and arrow when tapping the label (%#)",
  (Icon) => {
    renderWithProviders(
      <Layout>
        <a href="#people">
          <Icon className="catalog-icon" />
          <span>People</span>
          <ChevronRight className="browse-arrow" />
        </a>
      </Layout>,
    );
    const link = screen.getByRole("link", { name: "People" });
    const category = watchIcon(link, ".catalog-icon");
    const arrow = watchIcon(link, ".browse-arrow");
    enableTouch();
    expect(fireEvent.click(within(link).getByText("People"), { detail: 1 })).toBe(true);
    expect(category).toHaveBeenCalledOnce();
    expect(arrow).toHaveBeenCalledWith(
      { translate: ["0", "3px", "0"] },
      expect.objectContaining({ duration: 200 }),
    );
  },
);
