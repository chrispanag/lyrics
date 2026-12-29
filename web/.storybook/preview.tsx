import type { Decorator, Preview } from "@storybook/react-vite";
import { setupWorker } from "msw/browser";
import { createPreviewAnnotations } from "msw-storybook-addon/preview";
import { useLayoutEffect } from "react";

import { applyTheme, type Theme } from "@/lib/theme";
import type { User } from "@/lib/types";
import { API, handlers } from "@/test/handlers";
import { TestRoutes } from "@/test/routes";
import { TestProviders } from "@/test/TestProviders";
import "@fontsource-variable/inter";
import "@/styles/index.css";

const withProviders: Decorator = (Story, { parameters }) => {
  const path = parameters.path as string | undefined;
  return (
    <TestProviders
      user={parameters.user as User | null | undefined}
      route={parameters.route as string | string[] | undefined}
    >
      {path ? <TestRoutes routes={{ [path]: <Story /> }} /> : <Story />}
    </TestProviders>
  );
};

const withSheet: Decorator = (Story, { parameters }) =>
  parameters.sheet ? (
    <div className="sheet-surface min-h-dvh">
      <Story />
    </div>
  ) : (
    <Story />
  );

const withTheme: Decorator = (Story, context) => {
  const theme = context.globals.theme as Theme;
  useLayoutEffect(() => applyTheme(theme), [theme]);
  return <Story />;
};

const msw = createPreviewAnnotations(async () => {
  const worker = setupWorker(...handlers);
  await worker.start({
    quiet: true,
    onUnhandledFrame({ frame, defaults }) {
      if ("request" in frame && frame.request.url.startsWith(API)) defaults.error();
    },
  });
  return worker;
});

const preview: Preview = {
  decorators: [withSheet, withProviders, withTheme],
  beforeEach: msw.beforeEach,
  tags: ["autodocs"],
  globalTypes: {
    theme: {
      description: "Color theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "light", title: "Light", icon: "sun" },
          { value: "dark", title: "Dark", icon: "moon" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: import.meta.env.STORY_THEME === "dark" ? "dark" : "light" },
  parameters: {
    backgrounds: { disable: true },
    a11y: { test: "error" },
  },
};

export default preview;
