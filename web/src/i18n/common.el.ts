import type { CommonMessages } from "./common.en";
export const commonEl: CommonMessages = {
  browse: "Περιήγηση",
  profile: "Προφίλ",
  admin: "Διαχείριση",
  catalog: "Κατάλογος",
  myNotes: "Οι σημειώσεις μου",
  lists: "Λίστες",

  signIn: "Σύνδεση",
  cancel: "Ακύρωση",
  fewerOrRemove: "Δοκιμάστε λιγότερες λέξεις ή αφαιρέστε ένα φίλτρο.",
  fewerOrCheck: "Δοκιμάστε λιγότερες λέξεις ή ελέγξτε την ορθογραφία.",
  noFilterMatch: "Κανένα τραγούδι δεν ταιριάζει με όλα τα φίλτρα. Δοκιμάστε να αφαιρέσετε ένα.",
  emptyCatalog: "Εδώ θα εμφανίζονται τα τραγούδια που προστίθενται στον κατάλογο.",
  activeFilters: (count: number) => `Φίλτρα, ${count} σε χρήση`,
  filters: "Φίλτρα",
  artist: "Καλλιτέχνης",
  searching: "Αναζήτηση…",
  addSong: "Προσθήκη τραγουδιού",
  loadSongsFailed: "Δεν ήταν δυνατή η φόρτωση των τραγουδιών.",
  noMatches: "Δεν βρέθηκαν τραγούδια",
  noSongs: "Δεν υπάρχουν ακόμη τραγούδια",
  clearFilters: "Καθαρισμός φίλτρων",
  previousPage: "Προηγούμενη σελίδα",
  loadMoreFailed: "Δεν ήταν δυνατή η φόρτωση επιπλέον τραγουδιών.",
  tryAgain: "Δοκιμάστε ξανά",
  nextPage: "Επόμενη σελίδα",
  genre: "Είδος",
  noGenres: "Δεν υπάρχουν ακόμη είδη.",
  language: "Γλώσσα",
  anyLanguage: "Όλες οι γλώσσες",
  greek: "Ελληνικά",
  english: "Αγγλικά",
  sortBy: "Ταξινόμηση",
  relevance: "Συνάφεια",
  popular: "Δημοφιλέστερα",
  alphabetic: "Τίτλος (Α–Ω)",
  newest: "Νεότερα πρώτα",
  oldest: "Παλαιότερα πρώτα",
  clearAll: "Καθαρισμός όλων",
  showResults: "Εμφάνιση αποτελεσμάτων",

  delete: "Διαγραφή",

  removeFilter: "Αφαίρεση φίλτρου",
  loading: "Φόρτωση",
  close: "Κλείσιμο",

  songs: "Τραγούδια",

  navigation: "Πλοήγηση",
  search: "Αναζήτηση",
  song: "Τραγούδι",

  explore: "Εξερευνήστε τον κατάλογο",

  searchPlaceholder: "Τίτλος, καλλιτέχνης ή στίχοι",
  alsoKnownAs: "Εναλλακτικός τίτλος",
  searchSongs: "Αναζήτηση τραγουδιών",
  clearSearch: "Εκκαθάριση αναζήτησης",

  back: "Πίσω",

  french: "Γαλλικά",
  spanish: "Ισπανικά",
  italian: "Ιταλικά",
  turkish: "Τουρκικά",
  locale: "el",
  roles: { admin: "διαχειριστής", contributor: "συντάκτης", user: "χρήστης" },
  homeTitle: "Στίχοι ελληνικών τραγουδιών",
  homeIntro:
    "Αναζητήστε ένα τραγούδι με τον τίτλο του, το όνομα του καλλιτέχνη ή έναν στίχο που θυμάστε.",

  personTitle: (name: string) => `${name} – Τραγούδια και στίχοι`,

  genreTitle: (name: string) => `${name} – Στίχοι τραγουδιών`,

  pageTitle: (title: string, page: number) => `${title} – Σελίδα ${page}`,

  searchTitle: (query: string) => `Αναζήτηση για «${query}»`,

  songsBy: (name: string) => `${name} — Τραγούδια`,
  genreSongs: (name: string) => `Τραγούδια στην κατηγορία «${name}»`,
  songCount: (n: number) => `${n} ${n === 1 ? "τραγούδι" : "τραγούδια"}`,
  position: (at: number, total: number | string) => `${at} από ${total}`,
  backToList: (name: string, position: string) => `Πίσω στη λίστα «${name}», ${position}`,
};
