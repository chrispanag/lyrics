import { useEffect, useState } from "react";

/**
 * Defer optional imports until the document and its resources have loaded.
 * A late hydration or client navigation can miss the load event. Queue a task
 * in both cases so even a mount during the event waits for it to finish.
 */
export function usePageLoaded() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    function schedule() {
      timer = window.setTimeout(() => setLoaded(true), 0);
    }
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      window.clearTimeout(timer);
    };
  }, []);
  return loaded;
}

/** A speculative failure leaves React.lazy free to try again when opened. */
export function useWarmModule(load: () => Promise<unknown>, enabled: boolean) {
  useEffect(() => {
    if (enabled) void load().catch(() => {});
  }, [enabled, load]);
}
