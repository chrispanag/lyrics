// Use the same content markers on both builds, including the pre-optimization one.
export function visibilitySelector(path) {
  return path === "/"
    ? 'a[href^="/songs/"] h2'
    : 'article[aria-busy="false"] section:is([aria-label="Lyrics"], [aria-label="Στίχοι"]) .lyrics-size > span:first-child';
}

// Playwright serializes this function into the document before navigation.
export function markWhenVisible(selector) {
  function check() {
    const splash = document.querySelector(".startup-splash");
    const content = document.querySelector(selector);
    const rect = content?.getBoundingClientRect();
    if (
      content?.textContent.trim() &&
      content.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.top < innerHeight &&
      rect.right > 0 &&
      rect.left < innerWidth &&
      (!splash ||
        getComputedStyle(splash).visibility === "hidden" ||
        getComputedStyle(splash).opacity === "0")
    ) {
      performance.mark("uncovered");
    } else requestAnimationFrame(check);
  }
  requestAnimationFrame(check);
}
