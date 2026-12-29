export const FONT_SIZES = ["--text-base", "--text-lg", "--text-xl", "--text-2xl"] as const;

export const DEFAULT_FONT_SIZE = 1;

const FONT_SIZE_KEY = "lyrics:font-size";

export const FONT_SIZE_ATTRIBUTE = "data-lyrics-size";

export function storedFontSize(): number {
  try {
    const raw = localStorage.getItem(FONT_SIZE_KEY);
    if (raw === null) return DEFAULT_FONT_SIZE;
    const stored = Number(raw);
    return Number.isInteger(stored) && stored >= 0 && stored < FONT_SIZES.length
      ? stored
      : DEFAULT_FONT_SIZE;
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function drawnFontSize(): number {
  const drawn = Number(document.documentElement.getAttribute(FONT_SIZE_ATTRIBUTE) ?? Number.NaN);
  return Number.isInteger(drawn) && drawn >= 0 && drawn < FONT_SIZES.length
    ? drawn
    : storedFontSize();
}

export function applyFontSize(index: number): void {
  document.documentElement.setAttribute(FONT_SIZE_ATTRIBUTE, String(index));
}

export function storeFontSize(index: number): void {
  try {
    localStorage.setItem(FONT_SIZE_KEY, String(index));
  } catch {}
}

export const FONT_SIZE_BOOT_SCRIPT =
  `try{` +
  `let r=localStorage.getItem(${JSON.stringify(FONT_SIZE_KEY)});` +
  `let n=Number(r);` +
  `if(r!==null&&Number.isInteger(n)&&n>=0&&n<${FONT_SIZES.length})` +
  `document.documentElement.setAttribute(${JSON.stringify(FONT_SIZE_ATTRIBUTE)},String(n))` +
  `}catch(e){}`;
