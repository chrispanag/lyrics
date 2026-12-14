export const byRole = {
  all: {
    title: "Artists and writers",
    role: "",
    href: "/people",
    previewTitle: "Ερμηνευτές, συνθέτες και στιχουργοί",
    description:
      "Αναζητήστε καλλιτέχνες και δημιουργούς αλφαβητικά. Δείτε ποια τραγούδια ερμήνευσαν και σε ποια έγραψαν τη μουσική ή τους στίχους.",
  },
  performer: {
    title: "Performers",
    role: "performer",
    href: "/performers",
    previewTitle: "Ερμηνευτές – Τραγούδια και στίχοι",
    description:
      "Βρείτε τραγουδιστές και συγκροτήματα στον αλφαβητικό κατάλογο και διαβάστε τους στίχους των τραγουδιών που ερμήνευσαν.",
  },
  composer: {
    title: "Composers",
    role: "composer",
    href: "/composers",
    previewTitle: "Συνθέτες ελληνικών τραγουδιών",
    description:
      "Επιλέξτε έναν συνθέτη από τον αλφαβητικό κατάλογο για να βρείτε τα τραγούδια που μελοποίησε και να δείτε ποιοι τα ερμήνευσαν.",
  },
  lyricist: {
    title: "Lyricists",
    role: "lyricist",
    href: "/lyricists",
    previewTitle: "Στιχουργοί ελληνικών τραγουδιών",
    description:
      "Αναζητήστε στιχουργούς αλφαβητικά, διαβάστε τους στίχους τους και δείτε ποιοι έγραψαν τη μουσική για κάθε τραγούδι.",
  },
} as const;
export const directories = Object.values(byRole);

export type Directory = (typeof directories)[number];
