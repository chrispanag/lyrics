import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: ["pwa.mjs", "offline.mjs"],
  workers: 1,
  timeout: 120000,
  use: {
    baseURL: "http://127.0.0.1:4197",
    launchOptions: { executablePath: process.env.AGENT_CHROMIUM || undefined },
  },
  webServer: {
    command: "node scripts/benchmark-server.mjs",
    url: "http://127.0.0.1:4197",
    cwd: process.cwd(),
  },
});
