// Shared by the signed-in app and the standalone offline reader. Only the
// online app can supply authenticated reads. No token is persisted here.
export function currentOwner() {
  if (localStorage.getItem("lyrics:session") === null) return null;
  const profile = JSON.parse(localStorage.getItem("lyrics:last-user"));
  return profile?.email_verified_at ? profile.id : null;
}

function access(owner, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(`songfolio-lists-${owner}`, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("lists");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (owner !== currentOwner()) return resolve(null);
        const tx = db.transaction("lists", value ? "readwrite" : "readonly");
        const store = tx.objectStore("lists");
        const request = value ? store.put(value, "snapshot") : store.get("snapshot");
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export async function savedLists(owner) {
  const snapshot = await access(owner);
  return owner === currentOwner() ? snapshot : null;
}

// Bound concurrency and share song reads across lists. Rebuild membership
// from the server on each pass, even when the list timestamp hasn't changed.
async function collect(items, load) {
  const results = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await load(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 3) }, worker));
  return results;
}

export async function syncLists(owner, request, signal) {
  if (signal.aborted || currentOwner() !== owner) return;
  const get = (path) =>
    request(path, { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  const [{ data }, previous] = await Promise.all([get("/api/v1/lists"), savedLists(owner)]);
  const details = await collect(data, async (summary) => {
    if (summary.owner_id !== owner) throw new Error("Account changed");
    const list =
      summary.item_count === 0
        ? summary
        : await get(`/api/v1/lists/${encodeURIComponent(summary.id)}`);
    if (
      list.owner_id !== owner ||
      list.id !== summary.id ||
      (list.songs?.length ?? 0) !== list.item_count
    ) {
      throw new Error("Incomplete list");
    }
    return list;
  });
  const rows = new Map();
  const lists = details.map((list) => ({
    id: list.id,
    name: list.name,
    ids: (list.songs ?? []).map((row) => {
      rows.set(row.id, row);
      return row.id;
    }),
  }));
  const old = new Map(previous?.songs.map((song) => [song.id, song]));
  const songs = await collect([...rows.values()], async (row) => {
    const cached = old.get(row.id);
    const detail =
      cached && row.updated_at && cached.updated_at === row.updated_at
        ? cached
        : await get(`/api/v1/songs/${encodeURIComponent(row.id)}`);
    if (detail.id !== row.id || typeof detail.lyrics !== "string")
      throw new Error("Incomplete song");
    const { id, slug, title, alt_title, language, updated_at, lyrics } = detail;
    const credits = [...new Set((row.credits ?? []).map((credit) => credit.name))].join(" · ");
    return { id, slug, title, alt_title, language, updated_at, lyrics, credits };
  });
  // An interrupted download must not replace the last complete snapshot.
  if (!signal.aborted && currentOwner() === owner) await access(owner, { lists, songs });
}

export function watchLists(owner, client, request, signal) {
  if (signal.aborted || currentOwner() !== owner) return;
  let timer;
  let active;
  let registered = false;
  let lastSync = 0;
  async function sync() {
    if (signal.aborted || currentOwner() !== owner || !navigator.onLine) return;
    active?.abort();
    const controller = new AbortController();
    active = controller;
    try {
      if (!registered) {
        await navigator.serviceWorker.register("/sw.js");
        registered = true;
      }
      await syncLists(owner, request, controller.signal);
      if (!controller.signal.aborted) lastSync = Date.now();
    } catch {
      // Stop sibling reads on the first failure. Keep the last complete copy.
      controller.abort();
    } finally {
      if (active === controller) active = null;
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(sync, 350);
  }
  function visible() {
    if (!active && document.visibilityState === "visible" && Date.now() - lastSync > 60000)
      schedule();
  }
  const unsubscribe = client.getMutationCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "success" &&
      event.mutation.meta?.syncOfflineLists
    )
      schedule();
  });
  window.addEventListener("online", schedule, { signal });
  document.addEventListener("visibilitychange", visible, { signal });
  signal.addEventListener(
    "abort",
    () => {
      unsubscribe();
      clearTimeout(timer);
      active?.abort();
    },
    { once: true },
  );
  schedule();
}
