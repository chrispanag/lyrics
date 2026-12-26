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

it.each(["new text", ""])(
  "skips an edit superseded by another tab while draining the queue (%s)",
  async (body) => {
    const first = { ...note, id: "first", pending: true };
    localStorage.setItem(key, JSON.stringify([first, { ...note, pending: true }]));
    const [held, release] = deferred();
    const [started, start] = deferred();
    const writes: string[] = [];
    let remote = note.body;
    server.use(
      http.put(`${endpoint}/first`, async () => {
        if (!writes.length) {
          writes.push("first");
          start();
          await held;
        }
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(item, async ({ request }) => {
        remote = ((await request.json()) as { body: string }).body;
        writes.push(remote);
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(item, () => {
        remote = "";
        writes.push(remote);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(endpoint, () => HttpResponse.json(remote ? [{ ...note, body: remote }] : [])),
    );
    const a = createNotesStore(owner.id);
    const b = createNotesStore(owner.id);
    const stop = a.subscribe(() => {});
    await started;
    b.save(song, body);
    const end = b.subscribe(() => {});
    await waitFor(() => expect(b.read().pending).toBe(false));
    release();
    await waitFor(() => expect(a.read().pending).toBe(false));
    expect(writes).toEqual(["first", body]);
    expect(remote).toBe(body);
    stop();
    end();
  },
);

it("reads the queue only after acquiring the account lock", async () => {
  const [held, release] = deferred();
  const request = vi.fn(async (_key: string, _options: LockOptions, run: () => Promise<void>) => {
    await held;
    await run();
  });
  const put = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.put(item, put),
    http.get(endpoint, () => HttpResponse.json([note])),
  );
  localStorage.setItem(key, JSON.stringify([{ ...note, pending: true }]));
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  try {
    expect(request.mock.calls[0]?.[0]).toBe(key);
    localStorage.setItem(key, JSON.stringify([note]));
    release();
    await waitFor(() => expect(store.read().pending).toBe(false));
    expect(put).not.toHaveBeenCalled();
  } finally {
    stop();
    Reflect.deleteProperty(navigator, "locks");
  }
});

it("retains a rejected draft without blocking other notes or resending it until edited", async () => {
  const other = { ...note, id: "other" };
  localStorage.setItem(
    key,
    JSON.stringify([
      { ...note, pending: true },
      { ...other, pending: true },
    ]),
  );
  const rejected = vi.fn(() => new HttpResponse(null, { status: 422 }));
  const saved = vi.fn(() => new HttpResponse(null, { status: 204 }));
  let reads = 0;
  server.use(
    http.put(item, rejected),
    http.put(`${endpoint}/other`, saved),
    http.get(endpoint, () => {
      reads++;
      return HttpResponse.json([other]);
    }),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  try {
    await waitFor(() => expect(reads).toBe(1));
    expect(store.read().error).toBe("notesRejected");
    expect(store.read().notes.find((n) => n.id === song.id)).toMatchObject({
      body: note.body,
      rejected: true,
    });
    expect(saved).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(reads).toBe(2));
    expect(rejected).toHaveBeenCalledOnce();
    server.use(
      http.put(item, saved),
      http.get(endpoint, () => HttpResponse.json([other, { ...note, body: "Fixed" }])),
    );
    store.save(song, "Fixed");
    await waitFor(() => expect(store.read().pending).toBe(false));
    expect(saved).toHaveBeenCalledTimes(2);
    expect(store.read().error).toBe("");
  } finally {
    stop();
  }
});

it.each(["PUT", "DELETE"])("bounds a stalled %s and syncs the next note", async (method) => {
  const other = { ...note, id: "other" };
  localStorage.setItem(
    key,
    JSON.stringify([
      { ...note, body: method === "PUT" ? note.body : "", pending: true },
      { ...other, pending: true },
    ]),
  );
  const timeout = new AbortController();
  const clock = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(timeout.signal);
  const [started, start] = deferred();
  const saved = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.all(item, async ({ request }) => {
      start();
      await new Promise((resolve) =>
        request.signal.addEventListener("abort", resolve, { once: true }),
      );
      return HttpResponse.error();
    }),
    http.put(`${endpoint}/other`, saved),
    http.get(endpoint, () => HttpResponse.json([other])),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  try {
    await started;
    expect(clock).toHaveBeenCalledWith(20000);
    timeout.abort();
    await waitFor(() => expect(store.read().error).toBe("notesSyncError"));
    expect(saved).toHaveBeenCalledOnce();
    expect(store.read().pending).toBe(true);
    expect(JSON.parse(localStorage.getItem(key) ?? "[]")).toContainEqual(
      expect.objectContaining({ id: song.id, pending: true }),
    );
  } finally {
    stop();
    clock.mockRestore();
  }
});

it("writes only one song and skips the full read after a save or deletion", async () => {
  const library = Array.from({ length: 500 }, (_, i) => ({ ...note, id: String(i) }));
  const read = vi.fn(() => HttpResponse.json([note, ...library]));
  server.use(
    http.get(endpoint, read),
    http.put(item, () => new HttpResponse(null, { status: 204 })),
    http.delete(item, () => new HttpResponse(null, { status: 204 })),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  try {
    await waitFor(() => expect(store.read().notes).toHaveLength(501));
    const writes = vi.spyOn(Storage.prototype, "setItem");
    store.save(song, "Updated");
    await waitFor(() => expect(store.read().pending).toBe(false));
    expect(store.read().byId.get(song.id)?.body).toBe("Updated");
    store.save(song, "");
    await waitFor(() => expect(store.read().pending).toBe(false));
    expect(read).toHaveBeenCalledOnce();
    expect(writes.mock.calls.map(([name]) => name)).toEqual(
      Array(4).fill(`${key}:song:${song.id}`),
    );
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const cold = createNotesStore(owner.id);
    const end = cold.subscribe(() => {});
    expect(cold.read().byId.has(song.id)).toBe(false);
    expect(cold.read().notes).toHaveLength(500);
    end();
    store.forgetSynced();
    expect(localStorage.getItem(`${key}:song:${song.id}`)).toBeNull();
  } finally {
    stop();
  }
});

it("keeps a second tab's newer draft when the previous save completes", async () => {
  const [held, release] = deferred();
  const [started, start] = deferred();
  server.use(
    http.get(endpoint, () => HttpResponse.json([note])),
    http.put(item, async () => {
      start();
      await held;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const store = createNotesStore(owner.id);
  const changed = vi.fn();
  const stop = store.subscribe(changed);
  try {
    await waitFor(() => expect(store.read().ready).toBe(true));
    store.save(song, "Sending");
    await started;
    const second = createNotesStore(owner.id);
    second.save(song, "Still editing");
    window.dispatchEvent(new StorageEvent("storage", { key: `${key}:song:${song.id}` }));
    changed.mockClear();
    release();
    await waitFor(() => expect(changed).toHaveBeenCalled());
    await waitFor(() => expect(store.read().byId.get(song.id)?.body).toBe("Still editing"));
    store.forgetSynced();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const end = second.subscribe(() => {});
    expect(second.read().pending).toBe(true);
    expect(second.read().byId.get(song.id)?.body).toBe("Still editing");
    end();
  } finally {
    stop();
  }
});

it("replays a newer draft from an older offline reader over an acknowledged change", async () => {
  let remote = note.body;
  server.use(
    http.get(endpoint, () => HttpResponse.json([{ ...note, body: remote }])),
    http.put(item, async ({ request }) => {
      remote = ((await request.json()) as { body: string }).body;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  await waitFor(() => expect(store.read().ready).toBe(true));
  store.save(song, "Earlier");
  await waitFor(() => expect(store.read().pending).toBe(false));
  stop();
  const newer = { ...note, body: "Later", pending: true, editId: "legacy-edit" };
  localStorage.setItem(key, JSON.stringify([newer]));
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const cold = createNotesStore(owner.id);
  const end = cold.subscribe(() => {});
  try {
    expect(cold.read().notes).toEqual([newer]);
    cold.forgetSynced();
    expect(JSON.parse(localStorage.getItem(key) ?? "[]")).toEqual([newer]);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(cold.read().pending).toBe(false));
    expect(remote).toBe("Later");
    expect(cold.read().byId.get(song.id)?.body).toBe("Later");
  } finally {
    end();
  }
});

it("publishes an acknowledged deletion even if refreshing the library fails", async () => {
  localStorage.setItem(key, JSON.stringify([{ ...note, pending: true, body: "" }]));
  server.use(
    http.delete(item, () => new HttpResponse(null, { status: 204 })),
    http.get(endpoint, () => HttpResponse.error()),
  );
  const store = createNotesStore(owner.id);
  const stop = store.subscribe(() => {});
  try {
    await waitFor(() => expect(store.read().error).toBe("notesSyncError"));
    expect(store.read().pending).toBe(false);
    expect(store.read().notes).toEqual([]);
  } finally {
    stop();
  }
});

it("does not resend an earlier pending edit after a legacy tab syncs a newer note", async () => {
  localStorage.setItem(key, JSON.stringify([note]));
  createNotesStore(owner.id).save(song, "Earlier draft");
  const later = { ...note, body: "Later" };
  localStorage.setItem(key, JSON.stringify([{ ...later, pending: true, editId: "old-tab" }]));
  localStorage.setItem(key, JSON.stringify([later]));
  const put = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.put(item, put),
    http.get(endpoint, () => HttpResponse.json([later])),
  );
  const cold = createNotesStore(owner.id);
  const stop = cold.subscribe(() => {});
  try {
    await waitFor(() => expect(localStorage.getItem(`${key}:song:${song.id}`)).toBeNull());
    expect(cold.read().notes).toEqual([later]);
    expect(put).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it.each(["Earlier", "", null])(
  "keeps a newer edit across a legacy acknowledgement or logout (%s)",
  async (body) => {
    const prior = body === null ? note : { ...note, body, pending: true, editId: "older" };
    localStorage.setItem(key, JSON.stringify([prior]));
    createNotesStore(owner.id).save(song, "Later");
    if (body === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(body ? [{ ...note, body }] : []));
    const sent: string[] = [];
    server.use(
      http.put(item, async ({ request }) => {
        sent.push(((await request.json()) as { body: string }).body);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(endpoint, () => HttpResponse.json([{ ...note, body: "Later" }])),
    );
    const cold = createNotesStore(owner.id);
    const stop = cold.subscribe(() => {});
    try {
      await waitFor(() => expect(cold.read().pending).toBe(false));
      expect(sent).toEqual(["Later"]);
    } finally {
      stop();
    }
  },
);

it("retains a draft when an older tab signs out with another song pending", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const queued = { ...note, id: "other", pending: true };
  localStorage.setItem(key, JSON.stringify([note, queued]));
  createNotesStore(owner.id).save(song, "Draft");
  localStorage.setItem(key, JSON.stringify([queued]));
  const cold = createNotesStore(owner.id);
  const stop = cold.subscribe(() => {});
  expect(cold.read().byId.get(song.id)?.body).toBe("Draft");
  expect(cold.read().byId.get("other")).toEqual(queued);
  stop();
});

it("clears synced text without needing room for a second copy of pending edits", () => {
  localStorage.setItem(key, JSON.stringify([note]));
  const store = createNotesStore(owner.id);
  const draft = "New".repeat(1000);
  store.save(song, draft);
  const set = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k, v) {
    if (v.length > (this.getItem(k)?.length ?? 0)) throw new Error("quota");
    set.call(this, k, v);
  });
  store.forgetSynced();
  expect(localStorage.getItem(key)).toBeNull();
  const stored = localStorage.getItem(`${key}:song:${song.id}`) ?? "";
  expect(stored).not.toContain(note.body);
  expect(JSON.parse(stored)).toMatchObject({ body: draft, pending: true });
});
