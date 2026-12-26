// The last server snapshot may also contain queued edits from older clients.
// New edits live beside it until the next successful refresh. A blank body
// hides a deleted note even after the server acknowledges the deletion.
function validate(note) {
  if (
    !note ||
    !["id", "title", "slug", "language", "body"].every((k) => typeof note[k] === "string")
  )
    throw new Error("Invalid stored note");
  return note;
}

export function noteCache(key) {
  const prefix = `${key}:song:`;
  let raw;
  let signedOut = false;
  let base = new Map();

  function snapshot() {
    const value = localStorage.getItem(key);
    if (value !== raw) {
      const rows = JSON.parse(value ?? "[]");
      base = new Map(rows.map((row) => [validate(row).id, row]));
      signedOut = value === null || (rows.length > 0 && rows.every((n) => n.pending));
      raw = value;
    }
    return base;
  }

  // An older reader can still be open while the new worker waits.
  // Check both pending and acknowledged edits. An old tab removes
  // its edit ID when the server accepts the write.
  function resolve(id, legacy, value) {
    if (value === null) return legacy;
    const { legacyBody, legacyEdit, ...note } = validate(JSON.parse(value));
    if (note.id !== id) throw new Error("Stored note ID mismatch");
    // A previous client drops all synced rows on logout, keeping
    // only pending ones. Preserve our own drafts in that case.
    if (!legacy && signedOut && note.pending) return note;
    if (legacy?.pending && (legacy.editId ?? null) !== legacyEdit) return legacy;
    // Acknowledging the draft we edited preserves its body, including
    // the empty body of a deletion. A different body is a later edit.
    return (legacy?.body ?? "") === legacyBody ? note : legacy;
  }

  function changes() {
    const edits = new Map();
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith(prefix)) edits.set(name.slice(prefix.length), localStorage.getItem(name));
    }
    return edits;
  }

  // Capture the input to a library refresh. Fold the individual edits into
  // one snapshot only if no tab changed them while the request was in flight.
  function capture() {
    const before = snapshot();
    const edits = changes();
    const rows = new Map(before);
    for (const [id, value] of edits) {
      const note = resolve(id, before.get(id), value);
      if (note) rows.set(id, note);
    }
    return {
      rows,
      unchanged() {
        const current = changes();
        if (before !== snapshot() || edits.size !== current.size) return false;
        for (const [id, value] of edits) if (current.get(id) !== value) return false;
        return true;
      },
      forgetSynced() {
        // Shrink each record in place. Copying all drafts to a new
        // snapshot first can exceed quota and leave private data behind.
        const queued = [...before.values()].filter((n) => n.pending && rows.get(n.id) === n);
        if (queued.length) localStorage.setItem(key, JSON.stringify(queued));
        else localStorage.removeItem(key);
        for (const [id, edit] of edits) {
          if (localStorage.getItem(prefix + id) !== edit) continue;
          const note = rows.get(id);
          if (note?.pending && note !== before.get(id))
            localStorage.setItem(prefix + id, JSON.stringify({ ...note, legacyBody: "" }));
          else localStorage.removeItem(prefix + id);
        }
      },
      replace(notes) {
        const value = JSON.stringify(notes);
        if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
        for (const [id, edit] of edits) {
          if (localStorage.getItem(prefix + id) === edit) localStorage.removeItem(prefix + id);
        }
      },
    };
  }

  return {
    capture,
    matches: (name) => name === key || name?.startsWith(prefix),
    read: () => capture().rows,
    get: (id) => resolve(id, snapshot().get(id), localStorage.getItem(prefix + id)),
    put(note) {
      const legacy = snapshot().get(note.id);
      const legacyBody = legacy?.body ?? "";
      const legacyEdit = legacy?.pending ? (legacy.editId ?? null) : undefined;
      localStorage.setItem(prefix + note.id, JSON.stringify({ ...note, legacyBody, legacyEdit }));
    },
  };
}
