import { currentOwner, savedLists } from "/list-cache.js";

import { el } from "/offline.el.js";
import { en } from "/offline.en.js";

const english = document.cookie.split(";").some((entry) => entry.trim() === "songfolio-locale=en");
const t = english ? en : el;
document.documentElement.lang = english ? "en" : "el";
document.title = `${t.lists} · Songfolio`;
document.querySelector('header a[href="/lists"]').textContent = t.lists;
const content = document.querySelector("#content");
const status = document.querySelector("[role=status]");
const heading = document.querySelector("h1");
const connection = document.querySelector("#connection");
let owner;
let lists = [];
let songs = new Map();
const notesId = "notes";
const notes = new Map();

function deviceNotes() {
  return JSON.parse(localStorage.getItem(`lyrics:notes:${owner}`) ?? "[]");
}

// Only write a local change. The authenticated app sends it on reconnect.
function noteEditor(song) {
  const box = document.createElement("section");
  box.className = "personal-note";
  const edit = element("button", "");
  const field = document.createElement("textarea");
  field.dir = "auto";
  field.maxLength = 12000;
  field.rows = 5;
  field.setAttribute("aria-label", t.personalNote);
  const save = element("button", t.saveNote);
  let body = notes.get(song.id)?.body ?? "";
  function preview() {
    edit.replaceChildren(element("strong", body ? t.myNote : t.addNote));
    if (body) edit.append(element("span", body));
    box.replaceChildren(edit);
  }
  edit.onclick = () => {
    field.value = body;
    save.disabled = true;
    const cancel = element("button", t.cancel);
    cancel.onclick = preview;
    box.replaceChildren(field, cancel, save);
    field.focus();
  };
  field.oninput = () => {
    save.disabled = !field.value.trim() || field.value.trim() === body;
  };
  save.onclick = () => {
    try {
      if (currentOwner() !== owner) return clear();
      const rows = deviceNotes();
      const { id, slug, title, language } = song;
      if ((rows.find((n) => n.id === id)?.body ?? "") !== body) {
        status.textContent = t.noteChanged;
        return;
      }
      const updated = {
        id,
        slug,
        title,
        language,
        body: field.value.trim(),
        pending: true,
        editId: crypto.randomUUID(),
      };
      localStorage.setItem(
        `lyrics:notes:${owner}`,
        JSON.stringify([...rows.filter((n) => n.id !== id), updated]),
      );
      body = updated.body;
      notes.set(id, updated);
      preview();
      status.textContent = t.savedOnDevice;
      if (navigator.onLine) location.replace("/lists/notes");
    } catch {
      status.textContent = t.notesStorageError;
    }
  };
  preview();
  return box;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function link(text, href) {
  const node = element("a", text);
  node.href = href;
  return node;
}

function fold(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ς", "σ");
}

function row(title, detail, path) {
  const li = document.createElement("li");
  const anchor = link(title, path);
  if (detail) anchor.append(element("small", detail));
  li.append(anchor);
  return li;
}

function songPath(song, list) {
  return `/songs/${encodeURIComponent(song.slug)}?list=${encodeURIComponent(list.id)}`;
}

function showLists() {
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = t.placeholder;
  input.setAttribute("aria-label", t.search);
  const results = document.createElement("ul");
  const index = new Map();
  function search() {
    const term = fold(input.value.trim());
    results.replaceChildren();
    const seen = new Set();
    for (const list of lists) {
      if (!term || fold(list.name).includes(term)) {
        const count = list.ids.length;
        results.append(row(list.name, t.songCount(count), `/lists/${list.id}`));
      }
      if (!term) continue;
      for (const id of list.ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const song = songs.get(id);
        if (!index.has(id))
          index.set(id, fold([song.title, song.alt_title, song.credits, song.lyrics].join(" ")));
        if (index.get(id).includes(term))
          results.append(row(song.title, list.name, songPath(song, list)));
      }
    }
    if (!results.childElementCount) results.append(element("li", t.noResults));
  }
  input.oninput = search;
  search();
  content.append(input, results);
}

function showList(list) {
  heading.textContent = list.name;
  if (!list.ids.length) {
    content.textContent = list.id === notesId ? t.noPersonalNotes : t.empty;
    return;
  }
  const rows = document.createElement("ul");
  for (const id of list.ids) {
    const song = songs.get(id);
    rows.append(
      row(
        song.title,
        list.id === notesId ? notes.get(id)?.body.slice(0, 120) : song.credits,
        songPath(song, list),
      ),
    );
  }
  content.append(rows);
}

function showSong(song, list) {
  heading.textContent = song.title;
  const lyrics = element(
    "article",
    song.lyrics === undefined ? t.lyricsOnline : song.lyrics || t.noLyrics,
  );
  lyrics.lang = song.language;
  content.append(link(list.name, `/lists/${list.id}`));
  if (song.credits) content.append(element("p", song.credits));
  content.append(noteEditor(song), lyrics);
  const i = list.ids.indexOf(song.id);
  const nav = document.createElement("nav");
  if (i > 0) nav.append(link(t.previous, songPath(songs.get(list.ids[i - 1]), list)));
  if (i + 1 < list.ids.length) nav.append(link(t.next, songPath(songs.get(list.ids[i + 1]), list)));
  content.append(nav);
}

function clear() {
  lists = [];
  songs.clear();
  notes.clear();
  heading.textContent = t.lists;
  status.textContent = "";
  content.textContent = t.signIn;
}

async function render() {
  clear();
  owner = currentOwner();
  if (!owner) return;
  const snapshot = await savedLists(owner).catch(() => null);
  if (owner !== currentOwner()) return;
  songs = new Map(snapshot?.songs.map((song) => [song.id, song]));
  try {
    for (const note of deviceNotes()
      .filter((n) => n.body)
      .sort((a, b) => a.title.localeCompare(b.title, "el") || a.id.localeCompare(b.id))) {
      notes.set(note.id, note);
      if (!songs.has(note.id)) songs.set(note.id, note);
    }
  } catch {
    status.textContent = t.notesStorageError;
  }
  if (!snapshot && !notes.size) return;
  lists = [{ id: notesId, name: t.myNotes, ids: [...notes.keys()] }, ...(snapshot?.lists ?? [])];
  content.replaceChildren();
  const [, route, ref] = location.pathname.split("/");
  if (route === "lists" && ref) {
    const list = lists.find((item) => item.id === ref);
    if (list) return showList(list);
    status.textContent = t.missingList;
  }
  if (route === "songs" && ref) {
    const song =
      songs.get(ref) ?? [...songs.values()].find((item) => item.slug === decodeURIComponent(ref));
    if (song) {
      const requested = new URLSearchParams(location.search).get("list");
      const containing = lists.filter((item) => item.ids.includes(song.id));
      return showSong(song, containing.find((item) => item.id === requested) ?? containing[0]);
    }
    status.textContent = t.missingSong;
  }
  showLists();
}

try {
  const theme = localStorage.getItem("lyrics:theme");
  if (theme === "dark" || theme === "light") document.documentElement.style.colorScheme = theme;
  const size = localStorage.getItem("lyrics:font-size");
  document.documentElement.style.setProperty(
    "--lyrics-size",
    ["1rem", "1.125rem", "1.25rem", "1.5rem"][size] ?? "1.125rem",
  );
} catch {
  // Browser storage preferences are optional.
}

// Purge the visible list as well as storage when another tab signs out.
function checkAccount() {
  if (owner !== currentOwner()) clear();
}
window.addEventListener("storage", checkAccount);
window.addEventListener("pageshow", checkAccount);
window.addEventListener("online", () => {
  connection.hidden = false;
  connection.textContent = t.online;
  if (!content.querySelector("textarea") && [...notes.values()].some((n) => n.pending))
    location.replace("/lists/notes");
});
window.addEventListener("offline", () => {
  connection.hidden = false;
  connection.textContent = t.offline;
});
connection.textContent = t.offline;
connection.hidden = navigator.onLine;
render().catch(clear);
