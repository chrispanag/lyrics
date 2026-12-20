import type { Person } from "./types";

export function artistPhoto(person: Person) {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
  return `${base}/api/v1/people/${person.id}/photo?v=${encodeURIComponent(person.photo_updated_at ?? "")}`;
}

export function displayDate(value: string, locale: string) {
  if (value.length === 4) return value;
  return new Intl.DateTimeFormat(locale === "el" ? "el-GR" : "en-GB", {
    year: "numeric",
    month: "long",
    ...(value.length === 10 ? { day: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(value));
}
