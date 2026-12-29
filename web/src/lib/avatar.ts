import { apiUrl, toQuery } from "@/api/client";
import type { User } from "@/lib/types";

export type Identity = Pick<User, "id" | "email" | "display_name" | "avatar_updated_at">;

export function avatarSrc(user: Identity): string | null {
  if (!user.avatar_updated_at) return null;

  return apiUrl(`/api/v1/users/${user.id}/avatar${toQuery({ v: user.avatar_updated_at })}`);
}

export function initials(user: Pick<User, "email" | "display_name">): string {
  const name = user.display_name?.trim() ?? "";
  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0] ?? "")
      .join("")
      .toLocaleUpperCase();
  }
  return (Array.from(user.email)[0] ?? "?").toLocaleUpperCase();
}

const PALETTE = [
  "bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100",
  "bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-100",
  "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100",
  "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100",
  "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100",
  "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-100",
] as const;

export function avatarPalette(id: string): string {
  let hash = 0;
  for (const character of id) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 1_000_003;
  }
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0];
}
