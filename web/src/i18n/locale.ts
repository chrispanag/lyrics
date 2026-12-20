export type Locale = "el" | "en";
export const defaultLocale: Locale = "el";
export const localeCookie = "songfolio-locale";

export function resolveLocale(value?: string): Locale {
  return value === "en" ? "en" : defaultLocale;
}
