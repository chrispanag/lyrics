import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { ProfilePage } from "./ProfilePage";
import { makeUser } from "@/test/handlers";

const meta = {
  title: "Pages/Profile",
  component: ProfilePage,
  parameters: { layout: "fullscreen", sheet: true, route: "/profile" },
} satisfies Meta<typeof ProfilePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Guest: Story = {
  play: async ({ canvas, globals }) => {
    const group = canvas.getByRole("group", { name: "Appearance" });
    await expect(group).toBeVisible();
    const name = globals.theme === "dark" ? "Dark" : "Light";
    await userEvent.click(canvas.getByRole("radio", { name }));
    await expect(canvas.getByRole("radio", { name })).toBeChecked();
  },
};

const signedIn = {
  user: makeUser({ display_name: "Μαρία Φαραντούρη", role: "contributor" }),
  a11y: { config: { rules: [{ id: "label-content-name-mismatch", enabled: false }] } },
};

export const SignedIn: Story = {
  parameters: signedIn,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Μαρία Φαραντούρη" })).toBeVisible();
    await expect(canvas.getByText("contributor")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change password" })).toBeVisible();
  },
};

export const EditingName: Story = {
  parameters: signedIn,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit name" }));
    const field = canvas.getByLabelText("Display name");
    await expect(field).toHaveFocus();
    await expect(field).toHaveValue("Μαρία Φαραντούρη");
    await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
  },
};
