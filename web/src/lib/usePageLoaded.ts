import { useEffect, useState } from "react";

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

export function useWarmModule(load: () => Promise<unknown>, enabled: boolean) {
  useEffect(() => {
    if (enabled) void load().catch(() => {});
  }, [enabled, load]);
}
