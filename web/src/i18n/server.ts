import { articles as en } from "./articles.en";
import { articles as el } from "./articles.el";
import { cookies } from "next/headers";
import { localeCookie, resolveLocale } from "./locale";
import { messages } from "./messages";

export async function requestLocale() {
  return resolveLocale((await cookies()).get(localeCookie)?.value);
}

export async function requestMessages() {
  return messages[await requestLocale()];
}

export async function requestArticles() {
  return { el, en }[await requestLocale()];
}
