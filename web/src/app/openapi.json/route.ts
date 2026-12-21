import { SITE_ORIGIN } from "@/lib/site";

const text = { type: "string" };
const integer = { type: "integer" };
const uuid = { ...text, format: "uuid" };
const flag = { type: "boolean" };
const nullableText = { ...text, nullable: true };
const timestamps = {
  created_at: { ...text, format: "date-time" },
  updated_at: { ...text, format: "date-time" },
};
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const array = (items: object) => ({ type: "array", items });
const object = (properties: Record<string, object>, required: string[] = []) => ({
  type: "object",
  properties,
  ...(required.length && { required }),
});
const page = (name: string, extra: Record<string, object> = {}) =>
  object(
    {
      ...extra,
      data: array(ref(name)),
      meta: object({ total: integer, limit: integer, offset: integer }, [
        "total",
        "limit",
        "offset",
      ]),
    },
    ["data", "meta"],
  );
const named = { id: uuid, name: text, song_count: integer, ...timestamps };
const performer = { person_id: uuid, person_slug: text, name: text, position: integer };
const video = {
  youtube_url: nullableText,
  youtube_video_id: nullableText,
  release_year: { ...integer, nullable: true },
  notes: nullableText,
};
const schemas = {
  ReleaseYear: object({ year: integer, song_count: integer }, ["year", "song_count"]),
  Person: object(
    {
      ...named,
      slug: text,
      role_song_count: {
        ...integer,
        description: "Distinct songs in the requested role on role-filtered listings.",
      },
    },
    ["id", "name"],
  ),
  GenreArtist: object({ id: uuid, name: text, slug: text, song_count: integer }, [
    "id",
    "name",
    "slug",
    "song_count",
  ]),
  Genre: object({ ...named, slug: text }, ["id", "name", "slug"]),
  Recording: object(
    {
      id: uuid,
      label: nullableText,
      ...video,
      is_first: flag,
      position: integer,
      performers: array(object(performer)),
    },
    ["id", "performers"],
  ),
  SongCard: object(
    {
      id: uuid,
      slug: text,
      title: text,
      language: text,
      release_year: video.release_year,
      byline: text,
      matched_title: flag,
      matched_alt_title: text,
      matched_credits: array(text),
      remaining_byline: text,
      genres: array(object({ id: uuid, name: text, slug: text }, ["id", "name", "slug"])),
      snippet: text,
    },
    ["id", "slug", "title", "language", "release_year", "byline", "genres"],
  ),
  Song: object(
    {
      id: uuid,
      title: text,
      slug: text,
      alt_title: nullableText,
      language: text,
      ...video,
      credits: array(object({ ...performer, role: { ...text, enum: ["composer", "lyricist"] } })),
      genres: array(ref("Genre")),
      recordings: array(ref("Recording")),
      popularity: object({
        anonymous_clicks: integer,
        authenticated_clicks: integer,
        list_adds: integer,
        list_users: integer,
        score: { type: "number" },
      }),
      snippet: text,
      score: { type: "number" },
      created_by: { ...uuid, nullable: true },
      updated_by: { ...uuid, nullable: true },
      ...timestamps,
    },
    ["id", "title", "slug", "language", "credits", "genres", "recordings"],
  ),
  RelatedSong: object(
    {
      slug: text,
      title: text,
      language: text,
      release_year: video.release_year,
      match: { ...text, enum: ["composer", "performer", "lyricist", "genre"] },
      name: text,
    },
    ["slug", "title", "language", "release_year", "match", "name"],
  ),
  SongDetail: {
    allOf: [
      ref("Song"),
      object({ lyrics: text, related: { ...array(ref("RelatedSong")), maxItems: 6 } }),
    ],
  },
  List: object(
    {
      id: uuid,
      owner_id: uuid,
      name: text,
      description: nullableText,
      is_public: flag,
      is_default: flag,
      item_count: integer,
      songs: array(ref("Song")),
      ...timestamps,
    },
    ["id", "name", "is_public"],
  ),
  Error: object(
    {
      error: object(
        { code: text, message: text, details: { type: "object", additionalProperties: text } },
        ["code", "message"],
      ),
    },
    ["error"],
  ),
};

function query(name: string, description: string, schema: object = text) {
  return { name, in: "query", description, schema };
}
const pagination = [
  query("limit", "Maximum results per page.", {
    ...integer,
    minimum: 1,
    maximum: 100,
    default: 20,
  }),
  query("offset", "Number of matches to skip.", { ...integer, minimum: 0, default: 0 }),
];
const id = { name: "id", in: "path", required: true, schema: uuid, description: "Record UUID." };
function response(description: string, schema: object) {
  return { description, content: { "application/json": { schema } } };
}
function read(
  operationId: string,
  description: string,
  schema: object,
  parameters: object[] = [],
  security: object[] = [],
) {
  return {
    get: {
      operationId,
      summary: description,
      description,
      parameters,
      security,
      responses: {
        200: response("Successful read.", schema),
        default: response("Request failed. Check the error code and message.", ref("Error")),
      },
    },
  };
}
const owner = { bearerAuth: [] };
const paths = {
  "/release-years": read(
    "listReleaseYears",
    "List populated primary release years and song counts, earliest first.",
    page("ReleaseYear"),
  ),
  "/songs": read(
    "searchSongs",
    "Find songs by title, lyrics, credits or filters. Results omit full lyrics.",
    { anyOf: [page("Song"), page("SongCard", { artist: ref("GenreArtist") })] },
    [
      query(
        "view",
        "Use card for compact rows. The first unfiltered search page may include an artist with a distinct song count. Omit for complete summaries.",
        { ...text, enum: ["card"] },
      ),
      query("q", "Search text in the original script. Greek accents are optional."),
      ...["person", "composer", "lyricist", "performer"].map((role) =>
        query(role, `Filter by ${role} UUID.`, uuid),
      ),
      query("genre_slug", "Genre slug from /genres."),
      query("genre", "Genre UUID.", uuid),
      query("created_by", "Contributor UUID.", uuid),
      query("language", "Language code such as el or en."),
      query("year_from", "Earliest release year.", integer),
      query("year_to", "Latest release year.", integer),
      query("sort", "Ordering of matches.", {
        ...text,
        enum: ["relevance", "title", "newest", "oldest", "popularity"],
      }),
      ...pagination,
    ],
  ),
  "/songs/{ref}": read(
    "getSong",
    "Read lyrics, credits and recordings in first-recording order.",
    ref("SongDetail"),
    [{ ...id, name: "ref", schema: text, description: "Song slug or UUID." }],
  ),
  "/people": read(
    "searchPeople",
    "Find people by name, word prefix, nickname, slug or role.",
    page("Person"),
    [
      query("q", "Name to look up."),
      query("role", "Credit or performance role.", {
        ...text,
        enum: ["composer", "lyricist", "performer"],
      }),
      ...pagination,
    ],
  ),
  "/people/by-slug/{slug}": read("getArtist", "Look up a person by artist slug.", ref("Person"), [
    { ...id, name: "slug", schema: text, description: "Artist slug." },
  ]),
  "/people/{id}": read("getPerson", "Look up one person by UUID.", ref("Person"), [id]),
  "/genres/{slug}/artists": read(
    "getGenreArtists",
    "Up to six people with the most distinct songs in this genre, counting writing and performance credits.",
    page("GenreArtist"),
    [{ ...id, name: "slug", schema: text, description: "Genre slug." }],
  ),
  "/genres": read("listGenres", "List all genres and their catalog slugs.", page("Genre")),
  "/genres/{id}/description": read(
    "getGenreDescription",
    "Read the public introduction for one genre. An empty string means no introduction.",
    object({ description: text }, ["description"]),
    [id],
  ),
  "/lists/{id}": read(
    "getList",
    "Read a public list in order. Only its owner can read a private list.",
    ref("List"),
    [id],
    [{}, owner],
  ),
  "/lists": read(
    "listMyLists",
    "List the verified account’s own lists without their songs.",
    page("List"),
    [],
    [owner],
  ),
};

export function GET() {
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "Songfolio API",
      version: "1.0.0",
      description:
        "Read the Greek and English song catalog anonymously. Account access is only needed for personal lists.",
    },
    servers: [{ url: `${SITE_ORIGIN}/api/v1` }],
    externalDocs: { url: `${SITE_ORIGIN}/developers` },
    paths,
    components: {
      schemas,
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description:
            "Prelude session access token. Personal list access is restricted to the owner. Omit for public reads.",
        },
      },
    },
  });
}
