import { screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderWithProviders } from "@/test/render";
import { StartupSplash } from "./StartupSplash";
import { STARTUP_ATTRIBUTE } from "./startup";

afterEach(() => {
  document.documentElement.removeAttribute(STARTUP_ATTRIBUTE);
  performance.clearMarks("songfolio-session-ready");
});

it("leaves a pending session covered without a public server render", () => {
  document.documentElement.setAttribute(STARTUP_ATTRIBUTE, "");
  renderWithProviders(<StartupSplash />, { auth: { loading: true } });
  expect(screen.getByRole("progressbar", { name: "Loading Songfolio" })).toBeInTheDocument();
  expect(document.documentElement).toHaveAttribute(STARTUP_ATTRIBUTE);
});

it("dismisses the splash and records readiness after session restore", () => {
  document.documentElement.setAttribute(STARTUP_ATTRIBUTE, "");
  renderWithProviders(<StartupSplash />);
  expect(document.documentElement).not.toHaveAttribute(STARTUP_ATTRIBUTE);
  expect(performance.getEntriesByName("songfolio-session-ready")).toHaveLength(1);
});
