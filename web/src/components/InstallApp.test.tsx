import { renderWithProviders as render } from "@/test/render";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { InstallApp } from "./InstallApp";

const button = () => screen.queryByRole("button", { name: "Install Songfolio" });
function offer(prompt: () => Promise<unknown>) {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

it("hides the action in standalone windows and iOS home screen apps", () => {
  vi.spyOn(window, "matchMedia").mockReturnValueOnce({ matches: true } as MediaQueryList);
  const first = render(<InstallApp />);
  expect(button()).toBeNull();
  first.unmount();
  vi.spyOn(window, "navigator", "get").mockReturnValue({
    standalone: true,
  } as unknown as Navigator);
  render(<InstallApp />);
  expect(button()).toBeNull();
});

it("uses the native prompt once, then offers instructions after dismissal", async () => {
  render(<InstallApp />);
  const prompt = vi.fn().mockResolvedValue({ outcome: "dismissed" });
  offer(prompt);
  await userEvent.click(screen.getByRole("button", { name: "Install Songfolio" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Install Songfolio" }));
  expect(await screen.findByText("iPhone or iPad")).toBeVisible();
  expect(prompt).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("hides after accepting the native prompt", async () => {
  render(<InstallApp />);
  offer(async () => ({ outcome: "accepted" }));
  await userEvent.click(screen.getByRole("button", { name: "Install Songfolio" }));
  expect(button()).toBeNull();
});

it("falls back after an expired prompt and closes on browser installation", async () => {
  render(<InstallApp />);
  offer(async () => {
    throw new Error("expired");
  });
  await userEvent.click(screen.getByRole("button", { name: "Install Songfolio" }));
  expect(await screen.findByText("Android")).toBeVisible();
  act(() => {
    window.dispatchEvent(new Event("appinstalled"));
  });
  expect(button()).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});
