"""Catalog validation and matching helpers for the artist review."""
import csv
import json
import unicodedata
from collections import Counter, defaultdict


def clean(value):
    return " ".join((value or "").split())


def key(value):
    return "".join(c for c in unicodedata.normalize("NFD", value or "").casefold()
                   if c.isalnum())


def catalog(folder, prefix="page"):
    songs = {}
    total = None
    while total is None or len(songs) < total:
        page = json.loads((folder / f"{prefix}{len(songs)//100}.json").read_text())
        meta = page["meta"]
        if total is None:
            total = meta["total"]
        if (meta["offset"] != len(songs) or meta["total"] != total or
                len(page["data"]) != min(100, total - len(songs)) or not page["data"]):
            raise ValueError("Incomplete or inconsistent catalog snapshot")
        for song in page["data"]:
            if song["id"] in songs:
                raise ValueError("Repeated catalog ID, refresh snapshot")
            detail = folder / f"song-{song['id']}.json"
            if prefix == "page" and detail.exists():
                full = json.loads(detail.read_text())
                if full["id"] != song["id"] or full["updated_at"] != song["updated_at"]:
                    raise ValueError(f"Stale detail {detail}")
                song["lyrics"] = full["lyrics"]
            songs[song["id"]] = song
    return songs


def matches(rows, songs):
    # Use one index across artists. A match is a review signal, never a merge.
    titles, lyrics, fragments = (defaultdict(set) for _ in range(3))
    hits = defaultdict(lambda: defaultdict(set))

    def link(a, b, reason):
        hits[a][reason].add(str(b))
        if isinstance(b, int):
            hits[b][reason].add(str(a))

    def add(i, names, text):
        for name in set(map(key, names)) - {""}:
            for other in titles[name]:
                link(i, other, "title")
            titles[name].add(i)
        body = key(text)
        if not body:
            return
        for other in lyrics[body]:
            link(i, other, "lyrics")
        lyrics[body].add(i)
        # Shared passages survive line wrapping, punctuation and spoken asides.
        grams = {body[j:j+16] for j in range(len(body)-15)}
        overlap = Counter(other for g in grams for other in fragments[g])
        for other, n in overlap.items():
            if n >= 40 and other not in lyrics[body]:
                link(i, other, "passage")
        for g in grams:
            fragments[g].add(i)

    for i, s in songs.items():
        add(i, [s["title"], s.get("alt_title")], s.get("lyrics"))
    for r in rows:
        add(r["index"], [r["name"], r["page_name"]], r["lyrics"])
    return hits


def people(raw):
    return [clean(x) for x in raw.split(",")] if clean(raw) else []


def write_csv(path, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({k: "'" + v if isinstance(v, str) and v.lstrip().startswith(
                ("=", "+", "-", "@")) else v for k, v in row.items()})
