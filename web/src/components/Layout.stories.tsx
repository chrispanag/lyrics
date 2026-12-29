import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Layout } from "./Layout";
import { Page } from "./Page";
import { PlainSheet } from "./PlainSheet";
import { makeUser } from "@/test/handlers";
import { phoneGlobals, phoneParameters } from "@/test/viewport";

const meta = {
  title: "Shell/Layout",
  component: Layout,
  parameters: { layout: "fullscreen" },
  render: () => (
    <Layout>
      <PlainSheet>
        <Page width="content">
          <h1 className="text-2xl font-semibold">A page</h1>
          <p className="mt-2 text-fg-tertiary">The screen a route renders goes here.</p>
        </Page>
      </PlainSheet>
    </Layout>
  ),
} satisfies Meta<typeof Layout>;

export default meta;
type Story = StoryObj<typeof meta>;

const bottomBar = (canvas: ReturnType<typeof within>) =>
  canvas.queryByRole("navigation", { name: "Navigation" });

function paintedBy(className: string): string {
  const probe = document.createElement("div");
  probe.className = className;
  document.body.append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}

async function markUnder(bar: HTMLElement, name: string) {
  await waitFor(async () => {
    const mark = bar.querySelector<HTMLElement>(".bottom-bar-mark");
    if (!mark) throw new Error("No mark under the lit tab.");
    const tab = within(bar).getByRole("link", { name }).getBoundingClientRect();
    const drawn = mark.getBoundingClientRect();
    await expect(Math.abs(drawn.left - tab.left)).toBeLessThan(1);
    await expect(Math.abs(drawn.width - tab.width)).toBeLessThan(1);
    await expect(getComputedStyle(mark).opacity).toBe("1");
  });
}

export const Guest: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("complementary")).toBeVisible();
    await expect(bottomBar(canvas)).toBeNull();
  },
};

export const ScreenOnASheet: Story = {
  play: async ({ canvas }) => {
    const heading = await canvas.findByRole("heading", { name: "A page" });
    const sheet = heading.parentElement?.parentElement;
    if (!sheet) throw new Error("The screen has no sheet.");
    const box = sheet.getBoundingClientRect();

    await expect(box.left).toBe(64);
    await expect(box.top).toBe(8);
    await expect(document.documentElement.getBoundingClientRect().right - box.right).toBe(8);
    await expect(window.innerHeight - box.bottom).toBe(8);
    await expect(getComputedStyle(sheet).backgroundColor).not.toBe(
      getComputedStyle(document.body).backgroundColor,
    );
    await expect(document.documentElement.scrollHeight).toBe(window.innerHeight);
  },
};

export const SignedIn: Story = {
  parameters: {
    user: makeUser({ display_name: "Μαρία Φαραντούρη", role: "contributor" }),
    route: "/lists",
  },
};

export const Admin: Story = {
  parameters: {
    user: makeUser({ display_name: "Christos", role: "admin" }),
    route: "/admin/genres",
  },
};

export const RailLabels: Story = {
  parameters: { user: makeUser({ display_name: "Christos" }) },
  play: async ({ canvas }) => {
    const rail = canvas.getByRole("complementary");
    await expect(rail.getBoundingClientRect().width).toBe(64);

    const lists = within(rail).getByRole("link", { name: "Lists" });
    const label = within(lists).getByText("Lists", { ignore: '[aria-hidden="true"]' });
    await expect(getComputedStyle(label).opacity).toBe("0");

    lists.focus();
    await waitFor(() => expect(getComputedStyle(label).opacity).toBe("1"));
    await expect(label.getBoundingClientRect().left).toBeGreaterThanOrEqual(64);
    await expect(rail.getBoundingClientRect().width).toBe(64);
  },
};

export const PhoneSignedIn: Story = {
  parameters: {
    ...phoneParameters,
    user: makeUser({ display_name: "Μαρία Φαραντούρη", role: "contributor" }),
    route: "/lists",
  },
  globals: phoneGlobals,
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("complementary")).toBeNull();

    const bar = bottomBar(canvas);
    if (!bar) throw new Error("No bottom bar on a phone.");
    await expect(bar).toBeVisible();
    await expect(within(bar).getByRole("link", { name: "Lists" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(within(bar).getByRole("link", { name: "Profile" })).toBeVisible();
    await expect(within(bar).getByRole("button", { name: "Search" })).toBeVisible();

    const labelTop = (name: string) => within(bar).getByText(name).getBoundingClientRect().top;
    await expect(labelTop("Profile")).toBe(labelTop("Lists"));

    await markUnder(bar, "Lists");
    await userEvent.click(within(bar).getByRole("link", { name: "Profile" }));
    await markUnder(bar, "Profile");
  },
};

export const PhoneIsTheSheet: Story = {
  parameters: phoneParameters,
  globals: phoneGlobals,
  play: async ({ canvas }) => {
    const heading = await canvas.findByRole("heading", { name: "A page" });
    const surface = paintedBy("bg-surface");

    await expect(getComputedStyle(document.body).backgroundColor).toBe(surface);
    const column = heading.closest("main")?.firstElementChild;
    if (!column) throw new Error("The screen has no content column.");
    await expect(getComputedStyle(column).backgroundColor).toBe(surface);
    await expect(getComputedStyle(column).getPropertyValue("--sticky-bar-bg").trim()).toBe(
      getComputedStyle(document.documentElement).getPropertyValue("--color-surface").trim(),
    );

    const canvasColor = paintedBy("bg-canvas/95");
    const tabs = bottomBar(canvas);
    if (!tabs) throw new Error("No bottom bar on a phone.");
    await expect(getComputedStyle(tabs).backgroundColor).toBe(canvasColor);
    await expect(paintedBy("bg-canvas")).not.toBe(surface);
  },
};

export const PhoneGuest: Story = {
  parameters: phoneParameters,
  globals: phoneGlobals,
  play: async ({ canvas }) => {
    const bar = bottomBar(canvas);
    if (!bar) throw new Error("No bottom bar on a phone.");
    await expect(within(bar).queryByRole("link", { name: "Lists" })).toBeNull();
    await expect(within(bar).getByRole("link", { name: "Profile" })).toBeVisible();
    await markUnder(bar, "Browse");
  },
};

export const PhoneAdmin: Story = {
  parameters: {
    ...phoneParameters,
    user: makeUser({ display_name: "Christos", role: "admin" }),
    route: "/admin/genres",
  },
  globals: phoneGlobals,
  play: async ({ canvas }) => {
    const bar = bottomBar(canvas);
    if (!bar) throw new Error("No bottom bar on a phone.");
    await expect(within(bar).queryByRole("link", { name: "Admin" })).toBeNull();
    await expect(within(bar).getByRole("link", { name: "Profile" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await markUnder(bar, "Profile");
  },
};
