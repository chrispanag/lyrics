import type { Meta, StoryObj } from "@storybook/react-vite";
import { HttpResponse, http } from "msw";
import { expect } from "storybook/test";

import { ListDetailPage } from "./ListDetailPage";
import { ListsPage } from "./ListsPages";
import { SongOpenContext } from "@/lib/catalogPane";
import { catalogList } from "@/test/catalog";
import { API, list, listById, makeList, makeUser } from "@/test/handlers";

const owner = makeUser({ id: "user-1", display_name: "Christos" });

const rempetika = catalogList(4, { description: "Όσα παίζουμε τα Σάββατα." });

const meta = {
  title: "Pages/List",
  component: ListDetailPage,
  parameters: { layout: "fullscreen", sheet: true, path: "/lists/:listId", route: "/lists/list-1" },
  beforeEach({ msw }) {
    msw.use(listById(rempetika));
  },
} satisfies Meta<typeof ListDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AsOwner: Story = {
  parameters: { user: owner },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Ρεμπέτικα" })).toBeVisible();
    await import("@/components/SortableSongList");
    await expect(await canvas.findAllByRole("button", { name: /reorder/i })).toHaveLength(4);
    await expect(canvas.getByRole("button", { name: "More actions" })).toBeVisible();
  },
};

export const AsReader: Story = {
  parameters: { user: makeUser({ id: "user-2" }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: /save to my lists/i })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "More actions" })).toBeNull();
  },
};

export const BesideASong: Story = {
  parameters: { path: "/songs/:id", route: "/songs/thalassa-platia?list=list-1" },
  decorators: [
    (Story) => (
      <SongOpenContext value>
        <Story />
      </SongOpenContext>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { level: 2, name: "Ρεμπέτικα" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Θάλασσα Πλατιά/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  },
};

export const Empty: Story = {
  parameters: { user: owner },
  beforeEach({ msw }) {
    msw.use(listById(makeList()));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Ρεμπέτικα" })).toBeVisible();
  },
};

export const NotAvailable: Story = {
  parameters: { route: "/lists/list-404" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/not available/i)).toBeVisible();
  },
};

export const YourLists: Story = {
  render: () => <ListsPage />,
  parameters: { user: owner, path: "/lists", route: "/lists" },
  beforeEach({ msw }) {
    msw.use(
      http.get(`${API}/api/v1/lists`, () =>
        HttpResponse.json(
          list([
            makeList({ is_default: true, name: "Favorites", item_count: 12 }),
            makeList({ id: "list-2", name: "Ρεμπέτικα", item_count: 4 }),
            makeList({ id: "list-3", name: "Έντεχνα", is_public: false, item_count: 1 }),
          ]),
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Έντεχνα")).toBeVisible();
  },
};
