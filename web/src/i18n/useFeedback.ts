import { useCallback, useState } from "react";
import { useMessages } from "./client";
import type { Messages } from "./messages";

export function useFeedback<T>(empty: T) {
  const t = useMessages();
  type Format = (messages: Messages) => T;
  const [format, setFormat] = useState<Format | null>(null);
  const setFeedback = useCallback((next: Format | null) => setFormat(() => next), []);
  return [format ? format(t) : empty, setFeedback] as const;
}
