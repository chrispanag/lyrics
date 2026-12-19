import { expect, test } from "@playwright/test";
import { markWhenVisible, visibilitySelector } from "../scripts/visibility.mjs";

test("the song benchmark waits for a visible lyric line", async ({ page }) => {
  await page.setContent(`
    <a href="/songs/other"><h2>Catalog row</h2></a>
    <article aria-busy="false">
      <h1>Song title</h1>
      <section aria-label="Lyrics"><p class="lyrics-size"><span> </span></p></section>
    </article>
  `);
  await page.evaluate(markWhenVisible, visibilitySelector("/songs/example"));
  const marks = () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return performance.getEntriesByName("uncovered").length;
    });
  expect(await marks()).toBe(0);
  const line = page.locator(".lyrics-size span");
  await line.evaluate((el) => {
    el.style.visibility = "hidden";
    el.textContent = "First line";
  });
  expect(await marks()).toBe(0);
  await line.evaluate((el) => {
    el.style.cssText = "position: absolute; top: 150vh";
  });
  expect(await marks()).toBe(0);
  await line.evaluate((el) => el.removeAttribute("style"));
  expect(await marks()).toBe(1);
});
