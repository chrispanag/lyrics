import { expect, test } from "@playwright/test";

test("the splash only appears on the first document in a tab", async ({ page }) => {
  // Keep the app pre-hydration so even a one-frame replay is observable.
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
  const splash = page.getByRole("progressbar", { name: "Loading Songfolio" });
  await page.goto("/");
  await expect(splash).toBeVisible();

  await page.getByRole("link", { name: "Catalog", exact: true }).first().click();
  await expect(page).toHaveURL(/\/catalog$/);
  expect(await splash.isVisible()).toBe(false);

  await page.reload();
  expect(await splash.isVisible()).toBe(false);
});
