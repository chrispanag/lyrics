import { defineConfig, devices } from "@playwright/test";

/**
 * The signed-in specs need real Prelude credentials and skip without them. See
 * README → Running the end-to-end tests.
 */
const port = process.env.WEB_PORT ?? "5173";
const localURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",

  use: {
    baseURL: process.env.E2E_BASE_URL ?? localURL,
    launchOptions: process.env.AGENT_CHROMIUM ? { executablePath: process.env.AGENT_CHROMIUM } : {},
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],

  // Long timeout: `next dev` compiles on the first request, from a cold .next.
  // Point E2E_BASE_URL at a running server to skip this.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm exec next dev -p ${port}`,
        url: localURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
