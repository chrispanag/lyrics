import { type PointerEvent, useCallback, useEffect, useRef } from "react";

const HOVER_DELAY_MS = 75;

export function useIntentPrefetch(prefetch: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancel = useCallback(() => clearTimeout(timer.current), []);

  useEffect(() => cancel, [cancel]);

  const wait = useCallback(() => {
    cancel();
    timer.current = setTimeout(prefetch, HOVER_DELAY_MS);
  }, [cancel, prefetch]);

  const onPointerEnter = useCallback(
    (event: PointerEvent) => {
      if (event.pointerType === "mouse") wait();
    },
    [wait],
  );

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return wait();
      cancel();
      prefetch();
    },
    [cancel, wait, prefetch],
  );

  return {
    onPointerEnter,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onPointerDown,
    onFocus: wait,
    onBlur: cancel,
  };
}
