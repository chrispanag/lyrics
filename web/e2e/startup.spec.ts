import { expect, test } from "@playwright/test";

test("the splash only appears on the first document in a tab", async ({ page }) => {
  // Observe even a one-frame replay. A public page can dismiss the splash
  // while all external scripts are still in flight.
  await page.addInitScript(() => {
    new MutationObserver((changes) => {
      if (changes.some((entry) => entry.oldValue === null)) {
        document.documentElement.dataset.sawSplash = "yes";
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["data-starting"],
    });
  });
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
  const root = page.locator("html");
  await page.goto("/");
  await expect(root).toHaveAttribute("data-saw-splash", "yes");
  if (await page.locator("[data-public-ready]").count()) {
    await expect(root).not.toHaveAttribute("data-starting", "");
  }

  await page.getByRole("link", { name: "Κατάλογος", exact: true }).first().click();
  await expect(page).toHaveURL(/\/catalog$/);
  await expect(root).not.toHaveAttribute("data-saw-splash", "yes");

  await page.reload();
  await expect(root).not.toHaveAttribute("data-saw-splash", "yes");
});
