import type { StorybookConfig } from "@storybook/react-vite";
import { readFileSync } from "node:fs";
import path from "node:path";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-vitest"],
  framework: "@storybook/react-vite",
  staticDirs: ["./public"],
  typescript: { reactDocgen: "react-docgen" },
  viteFinal: (config, { configType }) => {
    config.resolve ??= {};
    config.resolve.alias = {
      ...config.resolve.alias,
      "@": path.resolve(import.meta.dirname, "../src"),
    };
    const { dependencies } = JSON.parse(
      readFileSync(path.join(import.meta.dirname, "../package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    config.optimizeDeps ??= {};
    config.optimizeDeps.include = [
      ...(config.optimizeDeps.include ?? []),
      ...Object.keys(dependencies).filter(
        (name) => name !== "next" && name !== "@fontsource-variable/inter",
      ),
    ];
    const nextPublic = Object.entries(process.env)
      .filter(([name]) => name.startsWith("NEXT_PUBLIC_"))
      .map(([name, value]) => [`process.env.${name}`, JSON.stringify(value)]);
    config.define = {
      ...config.define,
      ...Object.fromEntries(nextPublic),
      "process.env.NEXT_PUBLIC_API_BASE_URL": JSON.stringify("http://localhost:8080"),
      "process.env.NODE_ENV": JSON.stringify(
        configType === "PRODUCTION" ? "production" : "development",
      ),
      "process.env": "{}",
    };
    return config;
  },
};

export default config;
