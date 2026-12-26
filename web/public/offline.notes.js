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
  let base = new Map();

  function snapshot() {
    const value = localStorage.getItem(key);
    if (value !== raw) {
      const rows = JSON.parse(value ?? "[]");
      base = new Map(rows.map((row) => [validate(row).id, row]));
      raw = value;
    }
    return base;
  }

  function get(id) {
    const value = localStorage.getItem(prefix + id);
    if (value === null) return snapshot().get(id);
    const note = validate(JSON.parse(value));
    if (note.id !== id) throw new Error("Stored note ID mismatch");
    return note;
  }

  function changes() {
    const edits = new Map();
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith(prefix)) {
        const id = name.slice(prefix.length);
        edits.set(id, get(id));
      }
    }
    return edits;
  }

  return {
    get,
    changes,
    snapshot,
    matches: (name) => name === key || name?.startsWith(prefix),
    read: () => new Map([...snapshot(), ...changes()]),
    put: (note) => localStorage.setItem(prefix + note.id, JSON.stringify(note)),
    remove: (id) => localStorage.removeItem(prefix + id),
  };
}
