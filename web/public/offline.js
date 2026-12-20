import { currentOwner, savedLists } from "/list-cache.js";

const content = document.querySelector("#content");
const status = document.querySelector("[role=status]");
const heading = document.querySelector("h1");
const connection = document.querySelector("#connection");
let owner;
let lists = [];
let songs = new Map();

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
  input.placeholder = "Search songs and lyrics";
  input.setAttribute("aria-label", "Search your lists");
  const results = document.createElement("ul");
  const index = new Map();
  function search() {
    const term = fold(input.value.trim());
    results.replaceChildren();
    const seen = new Set();
    for (const list of lists) {
      if (!term || fold(list.name).includes(term)) {
        const count = list.ids.length;
        results.append(
          row(list.name, `${count} ${count === 1 ? "song" : "songs"}`, `/lists/${list.id}`),
        );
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
    if (!results.childElementCount) results.append(element("li", "No matching songs or lists."));
  }
  input.oninput = search;
  search();
  content.append(input, results);
}

function showList(list) {
  heading.textContent = list.name;
  if (!list.ids.length) {
    content.textContent = "This list is empty.";
    return;
  }
  const rows = document.createElement("ul");
  for (const id of list.ids) {
    const song = songs.get(id);
    rows.append(row(song.title, song.credits, songPath(song, list)));
  }
  content.append(rows);
}

function showSong(song, list) {
  heading.textContent = song.title;
  const lyrics = element("article", song.lyrics || "No lyrics have been added yet.");
  lyrics.lang = song.language;
  content.append(link(list.name, `/lists/${list.id}`), element("p", song.credits), lyrics);
  const i = list.ids.indexOf(song.id);
  const nav = document.createElement("nav");
  if (i > 0) nav.append(link("← Previous", songPath(songs.get(list.ids[i - 1]), list)));
  if (i + 1 < list.ids.length)
    nav.append(link("Next →", songPath(songs.get(list.ids[i + 1]), list)));
  content.append(nav);
}

function clear() {
  lists = [];
  songs.clear();
  heading.textContent = "Lists";
  status.textContent = "";
  content.textContent = "Connect and sign in to sync your lists on this device.";
}

async function render() {
  clear();
  owner = currentOwner();
  if (!owner) return;
  const snapshot = await savedLists(owner);
  if (!snapshot || owner !== currentOwner()) return;
  lists = snapshot.lists;
  songs = new Map(snapshot.songs.map((song) => [song.id, song]));
  content.replaceChildren();
  if (!lists.length) {
    content.textContent = "You don’t have any lists yet.";
    return;
  }
  const [, route, ref] = location.pathname.split("/");
  if (route === "lists" && ref) {
    const list = lists.find((item) => item.id === ref);
    if (list) return showList(list);
    status.textContent = "This list isn’t available offline.";
  }
  if (route === "songs" && ref) {
    const song =
      songs.get(ref) ?? snapshot.songs.find((item) => item.slug === decodeURIComponent(ref));
    if (song) {
      const requested = new URLSearchParams(location.search).get("list");
      const containing = lists.filter((item) => item.ids.includes(song.id));
      return showSong(song, containing.find((item) => item.id === requested) ?? containing[0]);
    }
    status.textContent = "This song isn’t in your synced lists.";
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
  connection.textContent = "Back online. Open Lists to sync changes.";
});
window.addEventListener("offline", () => {
  connection.hidden = false;
  connection.textContent = "You’re offline. Showing your last synced lists.";
});
connection.hidden = navigator.onLine;
render().catch(clear);
