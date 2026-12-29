import { describe, expect, it } from "vitest";

import { startsClearOfEdges, swipeDirection } from "./swipe";

const SCREEN = 390;

describe("startsClearOfEdges", () => {
  it("takes a touch that starts in the middle of the screen", () => {
    expect(startsClearOfEdges(SCREEN / 2, SCREEN)).toBe(true);
  });

  it("leaves a touch that starts at either edge to the browser", () => {
    expect(startsClearOfEdges(0, SCREEN)).toBe(false);
    expect(startsClearOfEdges(12, SCREEN)).toBe(false);
    expect(startsClearOfEdges(SCREEN, SCREEN)).toBe(false);
    expect(startsClearOfEdges(SCREEN - 12, SCREEN)).toBe(false);
  });

  it("stays wider than the browser's own edge gesture, and no wider than a thumb", () => {
    expect(startsClearOfEdges(30, SCREEN)).toBe(false);
    expect(startsClearOfEdges(44, SCREEN)).toBe(true);
    expect(startsClearOfEdges(SCREEN - 44, SCREEN)).toBe(true);
    expect(startsClearOfEdges(SCREEN - 30, SCREEN)).toBe(false);
  });
});

describe("swipeDirection", () => {
  it("reads a flick left as the next song and right as the previous one", () => {
    expect(swipeDirection(-120, 4, 180)).toBe("next");
    expect(swipeDirection(120, -4, 180)).toBe("previous");
  });

  it("ignores a movement too short to be meant", () => {
    expect(swipeDirection(-40, 0, 120)).toBeNull();
  });

  it("draws the line between a drag and a swipe at 60px across", () => {
    expect(swipeDirection(-59, 0, 200)).toBeNull();
    expect(swipeDirection(-60, 0, 200)).toBe("next");
  });

  it("ignores a drag that went mostly up or down", () => {
    expect(swipeDirection(-80, 60, 200)).toBeNull();
    expect(swipeDirection(80, -200, 300)).toBeNull();
  });

  it("still reads a swipe that drifted a little off the axis", () => {
    expect(swipeDirection(-100, 30, 200)).toBe("next");
  });

  it("draws the line between a swipe and a scroll at twice as far across", () => {
    expect(swipeDirection(-100, 100, 200)).toBeNull();
    expect(swipeDirection(-100, 49, 200)).toBe("next");
  });

  it("ignores a movement that took too long to be a flick", () => {
    expect(swipeDirection(-200, 0, 4000)).toBeNull();
  });

  it("draws the line between a flick and a finger that lingered at 800ms", () => {
    expect(swipeDirection(-200, 0, 800)).toBe("next");
    expect(swipeDirection(-200, 0, 801)).toBeNull();
  });
});
