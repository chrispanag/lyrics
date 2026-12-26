import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeAll, expect, it, vi } from "vitest";
import { ListDetailPage } from "./ListDetailPage";
import { ListsPage } from "./ListsPages";
import { SongDetailPage } from "./SongDetailPage";
import { createNotesStore } from "@/api/notesStore";
import { API, makeSong, makeUser, notFound } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";
import { TestRoutes } from "@/test/routes";
import { server } from "@/test/server";
import { TestProviders } from "@/test/TestProviders";
import { deferred } from "@/test/deferred";

beforeAll(async () => {
  await Promise.all([import("@/components/NoteEditor"), import("./MemberNotes")]);
});

const song = makeSong();
const owner = makeUser();
const endpoint = `${API}/api/v1/users/${owner.id}/notes`;
const item = `${endpoint}/${song.id}`;
const key = `lyrics:notes:${owner.id}`;
const note = {
  id: song.id,
  slug: song.slug,
  title: song.title,
  language: song.language,
  body: "Capo 2",
};
const route = `/songs/${song.slug}`;
const click = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole("button", { name }));

it("saves a private note, opens it through My notes, edits and deletes it", async () => {
  let body = "";
  server.use(
    http.get(endpoint, () => HttpResponse.json(body ? [{ ...note, body }] : [])),
    http.put(item, async ({ request }) => {
      body = ((await request.json()) as { body: string }).body;
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(item, () => {
      body = "";
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const view = renderWithProviders(<SongDetailPage />, { route, user: owner });
  await waitFor(() => expect(screen.getByRole("button", { name: "Add note" })).toBeEnabled());
  await click("Add note");
  expect(await screen.findByRole("button", { name: "Save note" })).toBeDisabled();
  await click("Cancel");
  await click("Add note");
  await userEvent.type(await screen.findByLabelText("Personal note"), " Capo 2 ");
  await click("Save note");
  await waitFor(() => expect(body).toBe("Capo 2"));
  expect(screen.getByText("Capo 2")).toBeVisible();
  view.unmount();
  renderWithProviders(
    <TestRoutes
      routes={{
        "/lists": <ListsPage />,
        "/lists/:listId": <ListDetailPage />,
        "/songs/:id": <SongDetailPage />,
      }}
    />,
    { route: "/lists", user: owner },
  );
  await userEvent.click(await screen.findByRole("link", { name: /My notes.*1 song/ }));
  expect(screen.queryByRole("button", { name: /Delete list|Share|More actions/ })).toBeNull();
  const link = await screen.findByRole("link", { name: /Capo 2/ });
  expect(link).toHaveAttribute("href", `${route}?list=notes`);
  await userEvent.click(link);
  await userEvent.click(await screen.findByRole("button", { name: "My note Capo 2" }));
  await userEvent.type(await screen.findByLabelText("Personal note"), " in Am");
  await click("Save note");
  await waitFor(() => expect(body).toBe("Capo 2 in Am"));
  await click("My note Capo 2 in Am");
  await click("Delete note");
  await click("Cancel");
  expect(await screen.findByLabelText("Personal note")).toHaveValue(body);
  await click("Delete note");
  await click("Delete note");
  await waitFor(() => expect(body).toBe(""));
  expect(screen.getByRole("button", { name: "Add note" })).toBeVisible();
});

it("retains edits across offline remounts and retries only for their owner", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const first = createNotesStore(owner.id);
  const stop = first.subscribe(() => {});
  first.save(song, "Capo 1");
  first.save(song, "Capo 2");
  stop();
  const other = renderWithProviders(<ListDetailPage />, {
    route: "/lists/notes",
    user: makeUser({ id: "other" }),
  });
  expect(await screen.findByText("No notes yet")).toBeVisible();
  other.unmount();
  const guest = renderWithProviders(<ListDetailPage />, { route: "/lists/notes" });
  expect(screen.getByText(/Sign in to see/)).toBeVisible();
  guest.unmount();
  const saves: string[] = [];
  server.use(
    http.put(item, async ({ request }) => {
      saves.push(await request.text());
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(endpoint, () => HttpResponse.json([note])),
  );
  renderWithProviders(<ListDetailPage />, { route: "/lists/notes", user: owner });
  expect(await screen.findByText(/Pending sync/)).toBeVisible();
  expect(screen.getByText("Capo 2")).toBeVisible();
  online.mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
  await waitFor(() => expect(screen.getByText(/Available offline/)).toBeVisible());
  expect(saves).toEqual([JSON.stringify({ body: "Capo 2" })]);
});

it("protects a newer local save during an in-flight read and retries after a failure", async () => {
  const [held, release] = deferred();
  server.use(
    http.get(endpoint, async () => {
      await held;
      return HttpResponse.json([note]);
    }),
    http.put(item, () => HttpResponse.error()),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  store.save(song, "New");
  release();
  await waitFor(() => expect(store.read().error).toBe("notesSyncError"));
  expect(store.read().notes[0]?.body).toBe("New");
  server.use(
    http.put(item, () => notFound("Song was deleted.")),
    http.get(endpoint, () => HttpResponse.json([])),
  );
  window.dispatchEvent(new Event("focus"));
  await waitFor(() => expect(store.read().pending).toBe(false));
  expect(store.read().notes).toEqual([]);
  stop();
});

it("keeps a queued deletion hidden when offline, and replays it on reconnect", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  localStorage.setItem(key, JSON.stringify([note]));
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  store.save(song, "");
  expect(store.read().notes).toEqual([]);
  stop();
  let deleted = false;
  server.use(
    http.delete(item, () => {
      deleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  online.mockReturnValue(true);
  const resumed = createNotesStore(owner.id);
  const end = resumed.subscribe(() => {});
  await waitFor(() => expect(deleted).toBe(true));
  await waitFor(() => expect(resumed.read().pending).toBe(false));
  end();
});

it("keeps the editor open when device storage is full", async () => {
  renderWithProviders(<SongDetailPage />, { route, user: owner });
  await waitFor(() => expect(screen.getByRole("button", { name: "Add note" })).toBeEnabled());
  await click("Add note");
  await userEvent.type(await screen.findByLabelText("Personal note"), "Am");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  await click("Save note");
  expect(screen.getByRole("alert")).toHaveTextContent("browser storage");
  expect(await screen.findByLabelText("Personal note")).toHaveValue("Am");
});

it("sends a guest to sign in", async () => {
  renderWithProviders(
    <TestRoutes routes={{ "/songs/:id": <SongDetailPage />, "/login": <p>Sign in here</p> }} />,
    { route },
  );
  await userEvent.click(await screen.findByRole("button", { name: "Add note" }));
  expect(screen.getByText("Sign in here")).toBeVisible();
});

it("closes private content on account switch and retains only pending work", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const queued = { ...note, id: "pending", slug: "pending", body: "My new idea", pending: true };
  localStorage.setItem(key, JSON.stringify([note, queued]));
  const view = render(
    <TestProviders route={route} user={owner}>
      <SongDetailPage />
    </TestProviders>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "My note Capo 2" }));
  expect(await screen.findByLabelText("Personal note")).toHaveValue("Capo 2");
  view.rerender(
    <TestProviders route={route} user={makeUser({ id: "other" })}>
      <SongDetailPage />
    </TestProviders>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Capo 2")).toBeNull();
  expect(JSON.parse(localStorage.getItem(key) ?? "[]")).toEqual([queued]);
});

it("warns before replacing a changed note with an older draft", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  localStorage.setItem(key, JSON.stringify([note]));
  renderWithProviders(<SongDetailPage />, { route, user: owner });
  await userEvent.click(await screen.findByRole("button", { name: "My note Capo 2" }));
  localStorage.setItem(key, JSON.stringify([{ ...note, body: "Capo 4" }]));
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await click("Save note");
  expect(screen.getByRole("alert")).toHaveTextContent("changed while you were editing");
  expect(await screen.findByLabelText("Personal note")).toHaveValue("Capo 2");
});

it("waits for the first sync before allowing a new note on a fresh device", async () => {
  const [held, release] = deferred();
  server.use(
    http.get(endpoint, async () => {
      await held;
      return HttpResponse.json([note]);
    }),
  );
  renderWithProviders(<SongDetailPage />, { user: owner, route, locale: "el" });
  expect(await screen.findByRole("button", { name: "Προσθήκη σημείωσης" })).toBeDisabled();
  release();
  expect(await screen.findByRole("button", { name: /Η σημείωσή μου Capo 2/ })).toBeVisible();
});

it("keeps a failed first read locked until the next successful sync", async () => {
  server.use(http.get(endpoint, () => HttpResponse.error()));
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  await waitFor(() => expect(store.read().error).toBe("notesSyncError"));
  expect(store.read().ready).toBe(false);
  server.use(http.get(endpoint, () => HttpResponse.json([note])));
  window.dispatchEvent(new Event("focus"));
  await waitFor(() => expect(store.read().notes).toEqual([note]));
  expect(store.read().ready).toBe(true);
  stop();
  store.forgetSynced();
  expect(localStorage.getItem(key)).toBeNull();
});

it("preserves unreadable local data and reports a storage problem", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  localStorage.setItem(key, '[{"pending":true}]');
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  expect(store.read().error).toBe("notesStorageError");
  expect(store.save(song, "Draft")).toBe("notesStorageError");
  stop();
  store.forgetSynced();
  expect(localStorage.getItem(key)).toBe('[{"pending":true}]');
});

it("shows server notes with a warning when the offline copy cannot be written", async () => {
  server.use(http.get(endpoint, () => HttpResponse.json([note])));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  await waitFor(() => expect(store.read().error).toBe("notesStorageError"));
  expect(store.read().notes).toEqual([note]);
  stop();
});
