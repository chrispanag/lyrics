import { ROLES, type User } from "@/lib/types";

const KEY = "lyrics:last-user";

export const SESSION_ATTRIBUTE = "data-session";

export const SESSION_BOOT_SCRIPT =
  `try{` +
  `if(localStorage.getItem(${JSON.stringify(KEY)})!==null)` +
  `document.documentElement.setAttribute(${JSON.stringify(SESSION_ATTRIBUTE)},"")` +
  `}catch(e){}`;

export function storedUser(): User | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return asUser(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function hasStoredUser(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function storeUser(user: User | null): void {
  try {
    const previous = storedUser()?.id;
    if (user) localStorage.setItem(KEY, JSON.stringify(user));
    else localStorage.removeItem(KEY);
    if (previous && previous !== user?.id) indexedDB.deleteDatabase(`songfolio-lists-${previous}`);
  } catch {}
}

function asUser(value: unknown): User | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<User>;
  const verified = candidate.email_verified_at;

  return typeof candidate.id === "string" &&
    typeof candidate.email === "string" &&
    ROLES.some((role) => role === candidate.role) &&
    (verified === null || typeof verified === "string")
    ? (candidate as User)
    : null;
}
