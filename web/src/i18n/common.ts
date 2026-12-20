import { useContext } from "react";
import { LocaleContext } from "./context";
import { commonEn } from "./common.en";
import { commonEl } from "./common.el";

// The shell and catalog only need this subset on a cold launch.
export function useCommon() {
  return useContext(LocaleContext) === "en" ? commonEn : commonEl;
}
