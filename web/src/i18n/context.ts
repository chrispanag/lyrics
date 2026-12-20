import { createContext } from "react";
import { defaultLocale, type Locale } from "./locale";
export const LocaleContext = createContext<Locale>(defaultLocale);
export const ChangeLocale = createContext<(next: Locale) => void>(() => {});
