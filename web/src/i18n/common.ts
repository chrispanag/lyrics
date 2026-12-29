import { useContext } from "react";
import { LocaleContext } from "./context";
import { commonEn } from "./common.en";
import { commonEl } from "./common.el";

export function useCommon() {
  return useContext(LocaleContext) === "en" ? commonEn : commonEl;
}
