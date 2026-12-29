const EDGE_GUARD_PX = 44;

const MIN_TRAVEL_PX = 60;

const AXIS_RATIO = 2;

const MAX_DURATION_MS = 800;

export type SwipeDirection = "previous" | "next";

export function startsClearOfEdges(clientX: number, viewportWidth: number): boolean {
  return clientX >= EDGE_GUARD_PX && clientX <= viewportWidth - EDGE_GUARD_PX;
}

export function swipeDirection(dx: number, dy: number, durationMs: number): SwipeDirection | null {
  if (durationMs > MAX_DURATION_MS) return null;
  if (Math.abs(dx) < MIN_TRAVEL_PX) return null;
  if (Math.abs(dx) < Math.abs(dy) * AXIS_RATIO) return null;

  return dx < 0 ? "next" : "previous";
}
