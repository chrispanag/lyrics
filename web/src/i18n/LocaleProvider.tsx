"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "@/lib/navigation";
import { LocaleContext, ChangeLocale } from "./context";
import { localeCookie, type Locale } from "./locale";

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { refresh } = useRouter();
  const [current, setCurrent] = useState(locale);
  function change(next: Locale) {
    // biome-ignore lint/suspicious/noDocumentCookie: only fixed locale codes are written, synchronously before refreshing the route.
    document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.lang = next;
    setCurrent(next);
    refresh?.();
  }
  return (
    <LocaleContext value={current}>
      <ChangeLocale value={change}>{children}</ChangeLocale>
    </LocaleContext>
  );
}
