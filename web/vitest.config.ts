import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import path from "node:path";

function storybookProject(theme: "light" | "dark") {
  return {
    extends: true,
    plugins: [storybookTest({ configDir: path.join(import.meta.dirname, ".storybook") })],
    test: {
      name: `storybook-${theme}`,
      env: { STORY_THEME: theme },
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({
          launchOptions: process.env.AGENT_CHROMIUM
            ? { executablePath: process.env.AGENT_CHROMIUM }
            : {},
        }),
        instances: [{ browser: "chromium" as const }],
      },
    },
  };
}

const nodeTests = [
  "src/api/contracts.test.ts",
  "src/api/serverOrigin.test.ts",
  "src/app/**/ReleaseArchive.test.tsx",
  "src/app/**/page.test.tsx",
  "src/app/**/catalogPage.test.tsx",
  "src/app/**/listPage.test.tsx",
  "src/app/agentDiscovery.test.ts",
  "src/app/sitemap.test.ts",
  "src/app/sitemap.xml/route.test.ts",
  "src/app/web-vitals/route.test.ts",
  "src/i18n/articles.test.tsx",
  "src/nextConfig.test.ts",
  "src/serverRender.test.tsx",
  "src/styles/tokens.test.ts",
];

const unitDefaults = {
  globals: true,
  setupFiles: ["./vitest.setup.ts"],
  css: false,
  restoreMocks: true,
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          ...unitDefaults,
          name: "unit",
          environment: "jsdom",
          exclude: ["node_modules/**", ".next/**", "e2e/**", ...nodeTests],
        },
      },
      {
        extends: true,
        test: {
          ...unitDefaults,
          name: "unit-node",
          environment: "node",
          include: nodeTests,
        },
      },
      storybookProject("light"),
      storybookProject("dark"),
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.stories.{ts,tsx}",
        "src/test/**",
        "src/**/*.d.ts",
        "src/app/layout.tsx",
        "src/app/Providers.tsx",
        "src/lib/nextNavigation.tsx",
      ],
      reporter: ["text-summary"],
      thresholds: { statements: 97, branches: 91, functions: 96, lines: 98 },
    },
  },
});
