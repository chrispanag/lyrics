export type Role = "user" | "contributor" | "admin";

export type CreditRole = "composer" | "lyricist";

export const CREDIT_ROLES: CreditRole[] = ["composer", "lyricist"];

export const ROLES: Role[] = ["user", "contributor", "admin"];

export const ROLE_RANK: Record<Role, number> = {
  user: 1,
  contributor: 2,
  admin: 3,
};

export const LANGUAGE_LABELS = {
  el: "greek",
  en: "english",
  fr: "french",
  es: "spanish",
  it: "italian",
  tr: "turkish",
} as const;

export function hasRole(role: Role | undefined, minimum: Role): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export function canEditSong(
  user: Pick<User, "id" | "role"> | null | undefined,
  song: Pick<Song, "created_by"> | null | undefined,
): boolean {
  if (!user) return false;
  if (hasRole(user.role, "admin")) return true;
  if (!song) return false;
  return hasRole(user.role, "contributor") && song.created_by === user.id;
}

export interface User {
  id: string;
  email: string;
  display_name: string | null;
  role: Role;
  email_verified_at: string | null;
  avatar_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Person {
  role_song_count?: number;
  bio?: string;
  nicknames?: string[];
  birth_date?: string;
  death_date?: string;
  photo_updated_at?: string;
  slug?: string;
  id: string;
  name: string;
  song_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Genre {
  description?: string;
  id: string;
  name: string;
  slug: string;
  song_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Credit {
  person_slug?: string;
  person_id: string;
  name: string;
  role: CreditRole;
  position: number;
}

export interface RecordingPerformer {
  person_slug?: string;
  person_id: string;
  name: string;
  position: number;
}

export interface Recording {
  id: string;
  label: string | null;
  youtube_url: string | null;
  youtube_video_id: string | null;
  release_year: number | null;
  notes: string | null;
  is_first: boolean;
  position: number;
  performers: RecordingPerformer[];
}

export interface RelatedSong {
  slug: string;
  title: string;
  language: string;
  release_year: number | null;
  match: CreditRole | "performer" | "genre";
  name: string;
}

export type CatalogSong = Song | SongPreview;
export interface SongResults extends ListResponse<CatalogSong> {
  artist?: { id: string; slug: string; name: string; song_count: number };
}

export interface SongPreview
  extends Pick<Song, "id" | "slug" | "title" | "language" | "release_year" | "snippet"> {
  byline: string;
  matched_title?: boolean;
  matched_alt_title?: string;
  matched_credits?: string[];
  remaining_byline?: string;
  genres: Pick<Genre, "id" | "slug" | "name">[];
}

export interface Song {
  related?: RelatedSong[];
  id: string;
  title: string;
  slug: string;
  alt_title: string | null;
  lyrics?: string;
  language: string;
  youtube_url: string | null;
  youtube_video_id: string | null;
  release_year: number | null;
  notes: string | null;
  credits: Credit[];
  genres: Genre[];
  recordings: Recording[];
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  snippet?: string;
  score?: number;
  popularity: SongPopularity;
}

export interface SongPopularity {
  anonymous_clicks: number;
  authenticated_clicks: number;
  list_adds: number;
  list_users: number;
  score: number;
}

export interface SongList {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  is_default: boolean;
  item_count: number;
  created_at: string;
  updated_at: string;
  songs?: Song[];
}

export interface PublicList {
  id: string;
  updated_at: string;
}

export interface CreditedPerson {
  slug?: string;
  id: string;
}

export interface ListResponse<T> {
  data: T[];
  meta: { total: number; limit: number; offset: number };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
  };
}

export interface SongInput {
  title: string;
  alt_title?: string | null;
  lyrics: string;
  language: string;
  notes?: string | null;
  credits: CreditInput[];
  genre_ids: string[];
  recordings: RecordingInput[];
}

export interface CreditInput {
  person_id?: string;
  name?: string;
  role: CreditRole;
  position: number;
}

export interface RecordingPerformerInput {
  person_id?: string;
  name?: string;
  position: number;
}

export interface RecordingInput {
  label?: string | null;
  youtube_url?: string | null;
  release_year?: number | null;
  notes?: string | null;
  is_first: boolean;
  position: number;
  performers: RecordingPerformerInput[];
}

export interface SongFilters {
  q?: string | undefined;
  performer?: string;
  composer?: string;
  lyricist?: string;
  person?: string | undefined;
  genre?: string;
  genre_slug?: string | undefined;
  language?: string | undefined;
  year_from?: number;
  year_to?: number;
  sort?: "relevance" | "title" | "newest" | "oldest" | "popularity";
  limit?: number;
  offset?: number;
}
