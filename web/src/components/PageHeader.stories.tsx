import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { expect } from "storybook/test";

import { PageHeader } from "./PageHeader";
import { Button } from "./ui";

const newList = (
  <Button size="sm">
    <Plus aria-hidden className="size-4" />
    New list
  </Button>
);

const meta = {
  title: "Primitives/PageHeader",
  component: PageHeader,
  args: { title: "Your lists" },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TitleOnly: Story = {};

export const WithActions: Story = {
  args: { actions: newList },
};

export const Phone: Story = {
  args: { title: "Τα αγαπημένα μου ρεμπέτικα του καλοκαιριού", actions: newList },
  decorators: [
    (Story) => (
      <div className="w-[390px] px-4">
        <div data-testid="frame">
          <Story />
        </div>
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const frame = canvas.getByTestId("frame").getBoundingClientRect();
    const title = canvas.getByRole("heading", { level: 1 }).getBoundingClientRect();
    const action = canvas.getByRole("button", { name: "New list" }).getBoundingClientRect();

    await expect(action.right).toBeLessThanOrEqual(frame.right);
    await expect(title.right).toBeLessThanOrEqual(frame.right);
    await expect(action.top).toBeGreaterThanOrEqual(title.bottom);
  },
};
