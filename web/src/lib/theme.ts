export type Theme = "light" | "dark" | "system";

const THEME_KEY = "lyrics:theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export const THEME_COLORS = { light: "#ffffff", dark: "#1c1917" } as const;

const THEME_COLOR_ID = "theme-color-override";

const OVERRIDE_COLORS = {
  light: THEME_COLORS.light.toUpperCase(),
  dark: THEME_COLORS.dark.toUpperCase(),
} as const;

export function applyTheme(theme: Theme): void {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle("dark", dark);
  let meta = document.getElementById(THEME_COLOR_ID) as HTMLMetaElement | null;
  if (theme === "system") {
    meta?.remove();
    return;
  }
  if (!meta) {
    meta = document.createElement("meta");
    meta.id = THEME_COLOR_ID;
    meta.name = "theme-color";
    document.head.prepend(meta);
  }
  meta.content = dark ? OVERRIDE_COLORS.dark : OVERRIDE_COLORS.light;
}

export const THEME_BOOT_SCRIPT =
  `try{` +
  `let t=localStorage.getItem(${JSON.stringify(THEME_KEY)})??"system";` +
  `let d=t==="dark"||(t==="system"&&window.matchMedia(${JSON.stringify(DARK_QUERY)}).matches);` +
  `document.documentElement.classList.toggle("dark",d);` +
  `if(t!=="system"){` +
  `let m=document.createElement("meta");m.id=${JSON.stringify(THEME_COLOR_ID)};m.name="theme-color";` +
  `m.content=d?${JSON.stringify(OVERRIDE_COLORS.dark)}:${JSON.stringify(OVERRIDE_COLORS.light)};` +
  `document.head.prepend(m)` +
  `}` +
  `}catch(e){}`;

export function storedTheme(): Theme {
  try {
    return (localStorage.getItem(THEME_KEY) as Theme | null) ?? "system";
  } catch {
    return "system";
  }
}

export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
}
