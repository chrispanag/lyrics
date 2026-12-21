// The phone can warm quick search without downloading every screen’s messages.
export const searchCopy = {
  en: {
    searchResults: "Song search results",
    searchUnavailable: "Search is unavailable right now.",
    queryEmpty: (query: string) => `No songs matched “${query}”.`,
    seeAllSongs: (count: string) => `See all ${count}`,
  },
  el: {
    searchResults: "Αποτελέσματα αναζήτησης τραγουδιών",
    searchUnavailable: "Η αναζήτηση δεν είναι διαθέσιμη αυτή τη στιγμή.",
    queryEmpty: (query: string) => `Δεν βρέθηκαν τραγούδια για «${query}».`,
    seeAllSongs: (count: string) => `Προβολή όλων των αποτελεσμάτων (${count})`,
  },
};
