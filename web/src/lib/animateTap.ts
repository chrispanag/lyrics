import type { MouseEvent, PointerEvent } from "react";

// Touch pointers implicitly capture the target until release or scroll cancellation.
export function pressIcon({ pointerType, isPrimary, target, type }: PointerEvent) {
  if (pointerType !== "touch" || !isPrimary || !(target instanceof Element)) return;
  target.closest("a, button")?.toggleAttribute("data-touch-press", type === "pointerdown");
}

const timing = { duration: 200, easing: "ease-out" };

/**
 * Capture before the control opens a sheet or navigates. The browser only
 * sends a click for a completed tap, and navigation never waits for a frame.
 * Delegating here also reaches the catalog's server-rendered links.
 */
export function animateTap({ detail, target }: MouseEvent) {
  if (
    !detail ||
    !(target instanceof Element) ||
    !window.matchMedia?.("(hover: none) and (prefers-reduced-motion: no-preference)").matches
  )
    return;

  const control = target.closest("a, button");
  if (!control) return;
  for (const icon of control.querySelectorAll(
    ".tab-icon, .turn-icon, .browse-arrow, .catalog-icon",
  )) {
    const classes = icon.classList;
    if (classes.contains("turn-icon")) {
      const fade = classes.contains("lucide-x");
      icon.animate(
        {
          rotate: ["0deg", "90deg"],
          opacity: [1, fade ? 0 : 1],
          visibility: ["visible", "visible"],
        },
        timing,
      );
    } else if (classes.contains("browse-arrow")) {
      const step = classes.contains("lucide-arrow-left") ? "-3px" : "3px";
      icon.animate({ translate: ["0", step, "0"] }, timing);
    } else if (classes.contains("lucide-pen-line")) {
      icon.animate({ translate: ["0", "-2px 1px", "1px -1px", "2px 1px", "0"] }, timing);
    } else {
      icon.animate(
        [{ transform: "none" }, { transform: accent(icon), offset: 0.45 }, { transform: "none" }],
        timing,
      );
    }
  }
}

function accent(icon: Element) {
  if (icon.matches(".lucide-disc-3")) return "scale(1.16) rotate(45deg)";
  if (icon.matches(".lucide-search, .lucide-mic-vocal")) return "scale(1.14) rotate(-14deg)";
  if (icon.matches(".lucide-library")) return "translateY(-2px) rotate(8deg) scale(1.1)";
  if (icon.matches(".lucide-list-music, .lucide-music-2")) return "translateY(-3px) rotate(-8deg)";
  return "translateY(-1px) scale(1.16)";
}
