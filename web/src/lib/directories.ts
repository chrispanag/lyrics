export const byRole = {
  all: {
    title: "artists",
    role: "",
    href: "/people",
  },
  performer: {
    title: "performers",
    role: "performer",
    href: "/performers",
  },
  composer: {
    title: "composers",
    role: "composer",
    href: "/composers",
  },
  lyricist: {
    title: "lyricists",
    role: "lyricist",
    href: "/lyricists",
  },
} as const;
export const directories = Object.values(byRole);

export type Directory = (typeof directories)[number];
