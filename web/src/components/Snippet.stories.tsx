import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { Snippet } from "./Snippet";

const meta = {
  title: "Catalog/Snippet",
  component: Snippet,
  args: {
    text: "Στης ⟦θάλασσας⟧ τα βάθη η ⟦αγάπη⟧ μου κοιμάται",
  },
} satisfies Meta<typeof Snippet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Highlighted: Story = {};

/**
 * Lyrics are contributor-typed and come back from `ts_headline` verbatim, so
 * markup in them must be shown, never parsed. See "Search" in CLAUDE.md.
 */
export const MarkupInLyrics: Story = {
  args: { text: "<b>bold</b> and ⟦<img src=x onerror=alert(1)>⟧" },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector("b, img")).toBeNull();
    await expect(canvas.getByText("<img src=x onerror=alert(1)>").tagName).toBe("MARK");
  },
};

export const LateMatch: Story = {
  args: {
    compact: true,
    text: "Άφησα το ρολόι μου στο λιμάνι\nκι απ’ το στενό παράθυρο του καφενέ μετρούσα ως το πρωί τη ⟦θάλασσα⟧ σε κύματα",
  },
  decorators: [
    (Story) => (
      <div className="w-64 max-w-full">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const mark = canvas.getByText("θάλασσα").getBoundingClientRect();
    const line = canvasElement.querySelector("p")?.getBoundingClientRect();
    await expect(mark.left).toBeGreaterThanOrEqual(line?.left ?? Infinity);
    await expect(mark.right).toBeLessThanOrEqual(line?.right ?? 0);
    await expect(canvas.queryByText(/λιμάνι/)).toBeNull();
  },
};

export const LongPhrase: Story = {
  args: {
    compact: true,
    text: "⟦περιμένοντας⟧ ⟦ξημερώματα⟧ ⟦επιστροφή⟧",
  },
  decorators: [
    (Story) => (
      <div className="w-48 max-w-full">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const line = canvasElement.querySelector("p")?.getBoundingClientRect();
    const words = canvasElement.querySelectorAll("mark");
    await expect(words).toHaveLength(3);
    for (const word of words) {
      const bounds = word.getBoundingClientRect();
      await expect(bounds.width).toBeGreaterThan(0);
      await expect(bounds.right).toBeLessThanOrEqual(line?.right ?? 0);
    }
  },
};
