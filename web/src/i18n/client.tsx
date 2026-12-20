"use client";
import { useContext } from "react";
import { LocaleContext, ChangeLocale } from "./context";
import { messages } from "./messages";
export function useMessages() {
  return messages[useContext(LocaleContext)];
}
export function useChangeLocale() {
  return useContext(ChangeLocale);
}
