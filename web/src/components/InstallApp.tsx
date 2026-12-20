import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { Button, Sheet } from "@/components/ui";
import { useStoredState } from "@/lib/useStoredState";

const InstallHelp = lazy(() =>
  import("./InstallHelp").catch(() => ({
    default: () => (
      <p>
        Couldn’t load the guide. Try Install in your browser menu or Share → Add to Home Screen in
        Safari.
      </p>
    ),
  })),
);

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

function standalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// Keep installation off the startup path. A browser may have offered its
// one-shot prompt before Profile mounted. Its menu still works in that case.
export function InstallApp() {
  const [installed, setInstalled] = useStoredState(false, standalone);
  const [help, setHelp] = useState(false);
  const pending = useRef<InstallPrompt | null>(null);

  useEffect(() => {
    if (installed) return;
    function remember(event: Event) {
      event.preventDefault();
      pending.current = event as InstallPrompt;
    }
    const hide = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", remember);
    window.addEventListener("appinstalled", hide);
    return () => {
      window.removeEventListener("beforeinstallprompt", remember);
      window.removeEventListener("appinstalled", hide);
    };
  }, [installed, setInstalled]);

  async function install() {
    const event = pending.current;
    pending.current = null;
    if (event) {
      try {
        if ((await event.prompt()).outcome === "accepted") setInstalled(true);
        return;
      } catch {
        // An expired prompt still leaves the browser menu available.
      }
    }
    setHelp(true);
  }

  if (installed) return null;
  return (
    <>
      <Button variant="secondary" className="mt-8 w-full" onClick={install}>
        Install Songfolio
      </Button>
      <Sheet open={help} onClose={() => setHelp(false)} title="Install Songfolio">
        {help && (
          <Suspense fallback="Loading…">
            <InstallHelp />
          </Suspense>
        )}
      </Sheet>
    </>
  );
}
