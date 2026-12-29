import type { Modifier } from "@dnd-kit/core";

export const verticalWithinList: Modifier = ({
  transform,
  draggingNodeRect,
  containerNodeRect,
}) => {
  if (!draggingNodeRect || !containerNodeRect) return { ...transform, x: 0 };

  const highest = containerNodeRect.top - draggingNodeRect.top;
  const lowest = containerNodeRect.bottom - draggingNodeRect.bottom;

  return { ...transform, x: 0, y: Math.min(Math.max(transform.y, highest), lowest) };
};
