export const articles = {
  about: {
    description: "Find Greek and English song lyrics, credits and recordings in Songfolio.",
    heading: "About Songfolio",
    intro:
      "Songfolio is a catalog of song lyrics, mostly in Greek, with English songs too. You can read the words, find out who wrote them and explore different recordings of the same song.",
    search: "Remember a line but forgot the title? Try a few words in the",
    catalog: "catalog",
    accents:
      ". Greek searches work with or without accents. Select a name in the credits to find more music by that writer or performer.",
    recordings:
      "A song can have several recordings. The first recording leads the list, followed by other performances. When a video is available, you can listen on YouTube as you read.",
    lists:
      "Anyone can browse without an account. Sign in to collect songs into lists, arrange them in playing order and share a public list with friends. Public lists can appear in search results.",
    credits:
      "Contributors add lyrics and recording details. The lyrics belong to their writers. When sharing a song, use its page link so readers can find the credits and any corrections.",
  },
  privacy: {
    description: "How Songfolio uses browser storage, counts song views and shares public lists.",
    heading: "Privacy on Songfolio",
    intro:
      "You can search and read songs without signing in. Search terms appear in the page address, so they can be visible in browser history and in links you share.",
    reading: "Reading and listening",
    views:
      "Songfolio counts song openings to calculate popularity. For guests, the browser stores a random identifier and sends it when a song opens. For signed-in readers, the server uses the account instead. Reopening the same song within 30 minutes counts once.",
    preferences:
      "Your browser also remembers settings such as theme and text size. Your language choice is stored in a cookie for one year. Clearing site data removes those local preferences and the guest identifier. Playing an embedded video connects your browser to YouTube.",
    offline: "Offline reading",
    personalNotes:
      "Your song notes are private, even on songs in public lists. Offline edits stay in this browser until they sync with your account, including if you sign out first. Clearing site data removes unsynced changes.",
    sync: "When you sign in, Songfolio automatically stores your lists, including private lists, and their lyrics in this browser. Anyone using the device while you’re signed in can read them offline. Sign out before sharing your device. Signing out or switching accounts removes the local copies.",
    accounts: "Accounts and lists",
    profile:
      "Songfolio uses Prelude for sign-in. Your profile includes your email address and any display name or photo you add. A copy of the profile is kept in browser storage to display while your session is restored. Sign out after using a shared device.",
    lists:
      "Private lists are visible to their owner. Public lists can be read without signing in and included in the sitemap. Check the name, description and songs before making a list public. Adding songs to lists also contributes to their popularity counts.",
  },
  developers: {
    description:
      "Search Songfolio’s song catalog, read credits and compare recordings with the free JSON API.",
    title: "Songfolio API documentation",
    intro:
      "Search Greek and English songs, check credits and compare recordings. Public reads are free. No account or API key is required.",
    spec: "OpenAPI specification",
    guide: "Agent guide",
    find: "Find a song",
    example:
      "Try a Greek word for “sea”. This request returns up to five matches. You can omit accents and use a line you remember from the lyrics.",
    response: "View the JSON response",
    browse: "Browse the catalog",
    songs:
      "Combine q with language, genre_slug or person. Sort by title, relevance, popularity, newest or oldest.",
    people:
      "Search by name with q. Filter by role to find a composer, lyricist or performer. Use /people/{id} to check one person.",
    genres: "Look up the available genre names and slugs.",
    lists: "Read a shared list in its owner’s order. A private list returns 404 to a guest.",
    authentication: "Authentication and errors",
    result: (
      <>
        . Pick a result from <code>data</code> and use its <code>slug</code> in{" "}
        <code>GET /api/v1/songs/{"{slug}"}</code>. The first recording comes first. Link readers to{" "}
        <code>/songs/{"{slug}"}</code> and credit the writers when quoting a short excerpt.
      </>
    ),
    pagination: (
      <>
        All endpoints below use <code>/api/v1</code>. Search results include <code>meta.total</code>
        . Request the next page by increasing <code>offset</code> by the number of items returned.
        The default limit is 20 and the maximum is 100.
      </>
    ),
    tokens: (
      <>
        Use anonymous requests for public data. In the signed-in app, a verified owner can read
        their own lists at <code>GET /api/v1/lists</code> with a Prelude bearer token. Keep session
        tokens private.
      </>
    ),
    errors: (
      <>
        Check <code>error.code</code> and <code>error.message</code> on failure. For a 400, check
        the filters. For a 404, check the slug or UUID. Send one request at a time and pause before
        retrying server errors.
      </>
    ),
  },
};
