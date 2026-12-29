import { fireEvent } from "@testing-library/react";
import { vi } from "vitest";

export function setScrollY(y: number): void {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
}

export function scrollToY(y: number): void {
  setScrollY(y);
  const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(performance.now());
    return 0;
  });
  try {
    fireEvent.scroll(window);
  } finally {
    frame.mockRestore();
  }
}

export function scrollDown(): void {
  scrollToY(200);
}

export function scrollUp(): void {
  scrollToY(0);
}

export function scrollEnd(): void {
  fireEvent(window, new Event("scrollend"));
}

export function setPageLength(scrollable: number): void {
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(
    window.innerHeight + scrollable,
  );
}
