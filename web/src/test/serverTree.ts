import type { DehydratedState } from "@tanstack/react-query";
import { HydrationBoundary } from "@tanstack/react-query";
import type { ReactElement } from "react";

type Node = ReactElement<Record<string, unknown>>;

export function topLevel(tree: ReactElement): Node[] {
  return (tree.props as { children: unknown[] }).children.flat().filter(Boolean) as Node[];
}

export function handover(
  tree: ReactElement,
): ReactElement<{ children: ReactElement; state?: DehydratedState }> | undefined {
  return topLevel(tree).find((node) => node.type === HydrationBoundary) as
    | ReactElement<{ children: ReactElement; state?: DehydratedState }>
    | undefined;
}

export function structuredData(tree: ReactElement): string | null {
  const script = topLevel(tree).find((node) => node.props.type === "application/ld+json");
  const inner = script?.props.dangerouslySetInnerHTML as { __html: string } | undefined;
  return inner?.__html ?? null;
}
