import { defineConfig } from "@playwright/test";

const executablePath = process.env.SONGFOLIO_CHROMIUM;

export default defineConfig({
  testMatch: ["pwa.mjs", "offline.mjs"],
  workers: 1,
  timeout: 120000,
  use: {
    launchOptions: executablePath ? { executablePath } : {},
    baseURL: "http://127.0.0.1:4197",
  },
  webServer: {
    command: "node scripts/benchmark-server.mjs",
    url: "http://127.0.0.1:4197",
    cwd: process.cwd(),
  },
});
