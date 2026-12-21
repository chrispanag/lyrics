export const commonEn = {
  browse: "Browse",
  profile: "Profile",
  admin: "Admin",
  catalog: "Catalog",
  myNotes: "My notes",
  lists: "Lists",

  signIn: "Sign in",
  cancel: "Cancel",
  fewerOrRemove: "Try fewer words, or remove a filter.",
  fewerOrCheck: "Try fewer words, or check the spelling.",
  noFilterMatch: "No song matches every filter. Try removing one.",
  emptyCatalog: "Songs added to the catalog will appear here.",
  activeFilters: (count: number) => `Filters, ${count} active`,
  filters: "Filters",
  artist: "Artist",
  searching: "Searching…",
  addSong: "Add song",
  loadSongsFailed: "Songs could not be loaded.",
  noMatches: "No songs matched",
  noSongs: "No songs yet",
  clearFilters: "Clear filters",
  previousPage: "Previous page",
  loadMoreFailed: "More songs could not be loaded.",
  tryAgain: "Try again",
  nextPage: "Next page",
  genre: "Genre",
  noGenres: "No genres yet.",
  language: "Language",
  anyLanguage: "Any language",
  greek: "Greek",
  english: "English",
  sortBy: "Sort by",
  relevance: "Relevance",
  popular: "Most popular",
  alphabetic: "Title (A–Z)",
  newest: "Newest first",
  oldest: "Oldest first",
  clearAll: "Clear all",
  showResults: "Show results",

  delete: "Delete",

  removeFilter: "Remove filter",
  loading: "Loading",
  close: "Close",

  songs: "Songs",

  navigation: "Navigation",
  search: "Search",
  song: "Song",

  explore: "Explore the catalog",

  searchPlaceholder: "Title, artist or lyrics",
  alsoKnownAs: "Also known as",
  searchSongs: "Search songs",
  clearSearch: "Clear search",

  back: "Back",

  french: "French",
  spanish: "Spanish",
  italian: "Italian",
  turkish: "Turkish",
  locale: "en",
  roles: { admin: "admin", contributor: "contributor", user: "user" },
  homeTitle: "Greek song lyrics",
  homeIntro: "Search for a song by title, artist or a line you remember.",

  personTitle: (name: string) => `${name} – Songs and lyrics`,

  genreTitle: (name: string) => `${name} – Song lyrics`,

  pageTitle: (title: string, page: number) => `${title} – Page ${page}`,

  searchTitle: (query: string) => `Search: ${query}`,

  songsBy: (name: string) => `Songs by ${name}`,
  genreSongs: (name: string) => `${name} songs`,
  songCount: (n: number) => `${n} ${n === 1 ? "song" : "songs"}`,
  position: (at: number, total: number | string) => `${at} of ${total}`,
  backToList: (name: string, position: string) => `Back to ${name}, ${position}`,
};
export type CommonMessages = typeof commonEn;
