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
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await load(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 3) }, worker));
}

function creditNames(row) {
  return [...new Set(row.credits)].join(" · ");
}

export async function syncLists(owner, request, signal) {
  if (signal.aborted || currentOwner() !== owner) return;
  const get = (path) =>
    request(path, { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  const [manifest, previous] = await Promise.all([get("/api/v1/offline-lists"), savedLists(owner)]);
  if (manifest.owner_id !== owner) throw new Error("Account changed");
  const rows = new Map();
  const lists = manifest.lists.map(({ id, name, songs }) => ({
    id,
    name,
    ids: songs.map((row) => {
      if (!row.id || !row.updated_at || !Array.isArray(row.credits))
        throw new Error("Incomplete song");
      rows.set(row.id, row);
      return row.id;
    }),
  }));
  const available = new Map(previous?.songs.map((song) => [song.id, song]));
  if (
    previous &&
    JSON.stringify(previous.lists) === JSON.stringify(lists) &&
    [...rows.values()].every((row) => {
      const song = available.get(row.id);
      return song?.updated_at === row.updated_at && song.credits === creditNames(row);
    })
  )
    return;
  const changed = [...rows.values()].filter(
    (row) => available.get(row.id)?.updated_at !== row.updated_at,
  );
  const batches = [];
  for (let i = 0; i < changed.length; i += 50) batches.push(changed.slice(i, i + 50));
  await collect(batches, async (batch) => {
    const ids = batch.map((row) => row.id);
    const response = await request("/api/v1/offline-songs", {
      method: "POST",
      body: { song_ids: ids },
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (response.owner_id !== owner || response.songs.length !== ids.length)
      throw new Error("Incomplete batch");
    const fetched = new Map(response.songs.map((song) => [song.id, song]));
    for (const row of batch) {
      const song = fetched.get(row.id);
      if (song?.updated_at !== row.updated_at || typeof song.lyrics !== "string")
        throw new Error("Song changed during sync");
      available.set(row.id, song);
    }
  });
  const songs = [...rows.values()].map((row) => {
    const detail = available.get(row.id);
    const { id, slug, title, alt_title, language, updated_at, lyrics } = detail;
    const credits = creditNames(row);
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
