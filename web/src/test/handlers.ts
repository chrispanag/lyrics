import { HttpResponse, http } from "msw";

import { songMatchesRef } from "@/lib/listContext";
import type {
  Genre,
  ListResponse,
  Person,
  Recording,
  Song,
  SongList,
  SongPopularity,
  User,
} from "@/lib/types";

export const API = "http://localhost:8080";

export function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: "song-1",
    title: "Θάλασσα Πλατιά",
    slug: "thalassa-platia",
    alt_title: null,
    lyrics: "Στης θάλασσας τα βάθη\nη αγάπη μου κοιμάται",
    language: "el",
    youtube_url: null,
    youtube_video_id: null,
    release_year: 1964,
    notes: null,
    credits: [{ person_id: "person-1", name: "Μίκης Θεοδωράκης", role: "composer", position: 0 }],
    genres: [],
    recordings: [],
    created_by: null,
    updated_by: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    popularity: makePopularity(),
    ...overrides,
  };
}

export function makePopularity(overrides: Partial<SongPopularity> = {}): SongPopularity {
  return {
    anonymous_clicks: 0,
    authenticated_clicks: 0,
    list_adds: 0,
    list_users: 0,
    score: 0,
    ...overrides,
  };
}

export function makeUnaddressedSong(overrides: Partial<Song> = {}): Song {
  const { slug: _slug, ...unaddressed } = makeSong(overrides);
  return unaddressed as Song;
}

export function makeRecording(overrides: Partial<Recording> = {}): Recording {
  return {
    id: "recording-1",
    label: null,
    youtube_url: null,
    youtube_video_id: null,
    release_year: 1964,
    notes: null,
    is_first: true,
    position: 0,
    performers: [{ person_id: "person-2", name: "Γιώργος Νταλάρας", position: 0 }],
    ...overrides,
  };
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    email: "singer@example.com",
    display_name: null,
    role: "user",
    email_verified_at: "2024-01-01T00:00:00Z",
    avatar_updated_at: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function makePerson(overrides: Partial<Person> = {}): Person {
  return {
    id: "person-1",
    name: "Μίκης Θεοδωράκης",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function makeGenre(overrides: Partial<Genre> = {}): Genre {
  return {
    id: "genre-1",
    name: "Ρεμπέτικο",
    slug: "rempetiko",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function makeList(overrides: Partial<SongList> = {}): SongList {
  return {
    id: "list-1",
    owner_id: "user-1",
    name: "Ρεμπέτικα",
    description: null,
    is_public: true,
    is_default: false,
    item_count: 0,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    songs: [],
    ...overrides,
  };
}

export function list<T>(data: T[], meta: Partial<ListResponse<T>["meta"]> = {}): ListResponse<T> {
  return { data, meta: { total: data.length, limit: 20, offset: 0, ...meta } };
}

export function listById(...lists: SongList[]) {
  return http.get(`${API}/api/v1/lists/:id`, ({ params }) => {
    const found = lists.find((list) => list.id === params.id);
    return found ? HttpResponse.json(found) : notFound("List was not found.");
  });
}

export function songByRef(...songs: Song[]) {
  return http.get(`${API}/api/v1/songs/:ref`, ({ params }) => {
    const found = songs.find((song) => songMatchesRef(song, String(params.ref)));
    return found ? HttpResponse.json(found) : notFound("Song was not found.");
  });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: Record<string, string>,
) {
  return HttpResponse.json(
    { error: { code, message, ...(details ? { details } : {}) } },
    { status },
  );
}

export function notFound(message: string) {
  return apiError(404, "not_found", message);
}

export const handlers = [
  http.get(`${API}/api/v1/users/:owner/notes`, () => HttpResponse.json([])),
  http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list([makeSong()]))),
  http.get(`${API}/api/v1/songs/:id`, () => HttpResponse.json(makeSong())),
  http.get(`${API}/api/v1/release-years`, () => HttpResponse.json(list([]))),
  http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list<Genre>([]))),
  http.get(`${API}/api/v1/genres/:id/description`, () => HttpResponse.json({ description: "" })),
  http.get(`${API}/api/v1/people`, () => HttpResponse.json(list([]))),
  http.get(`${API}/api/v1/people/:id`, () => HttpResponse.json(makePerson())),
  http.get(`${API}/api/v1/me`, () => HttpResponse.json(makeUser())),
  http.get(`${API}/api/v1/lists`, () => HttpResponse.json(list([]))),
  http.get(`${API}/api/v1/songs/:id/lists`, () => HttpResponse.json({ list_ids: [] })),
  http.post(`${API}/api/v1/songs/:id/clicks`, () => new HttpResponse(null, { status: 204 })),
];
