import { expect, test } from "@playwright/test";

test("starts in Greek and remembers the guest's choice across routes and reloads", async ({
  page,
}) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  const html = page.locator("html");
  await page.goto("/profile");
  await expect(html).toHaveAttribute("lang", "el");
  await expect(page.getByRole("heading", { name: "Περιηγείστε ως επισκέπτης" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Ελληνικά" })).toBeChecked();
  await page.getByText("English", { exact: true }).click();
  await expect(html).toHaveAttribute("lang", "en");
  await expect(page.getByRole("group", { name: "Interface language" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
  await page.getByRole("link", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByRole("textbox", { name: "Email" }).fill("visitor@example.com");
  await page.getByRole("button", { name: "Ελληνικά" }).click();
  await expect(page.getByRole("heading", { name: "Καλώς ήρθατε ξανά" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("visitor@example.com");
  await page.getByRole("button", { name: "English" }).click();
  await expect(html).toHaveAttribute("lang", "en");
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About Songfolio" })).toBeVisible();
  await page.goto("/profile");
  await page.getByText("Ελληνικά", { exact: true }).click();
  await expect(html).toHaveAttribute("lang", "el");
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "Σχετικά με το Songfolio" })).toBeVisible();
  expect(failures).toEqual([]);
});

test("serves Greek HTML for an invalid cookie without client JavaScript", async ({ request }) => {
  const response = await request.get("/privacy", { headers: { Cookie: "songfolio-locale=de" } });
  const html = await response.text();
  expect(html).toContain('lang="el"');
  expect(html).toContain("Απόρρητο στο Songfolio");
});
