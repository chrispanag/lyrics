const START = "⟦";
const STOP = "⟧";

export interface SnippetSegment {
  text: string;
  highlighted: boolean;
}

export function parseSegments(text: string): SnippetSegment[] {
  const segments: SnippetSegment[] = [];
  let rest = text;

  while (rest.length > 0) {
    const start = rest.indexOf(START);
    if (start === -1) {
      segments.push({ text: rest, highlighted: false });
      break;
    }

    if (start > 0) {
      segments.push({ text: rest.slice(0, start), highlighted: false });
    }

    const stop = rest.indexOf(STOP, start + START.length);
    if (stop === -1) {
      segments.push({ text: rest.slice(start + START.length), highlighted: false });
      break;
    }

    segments.push({ text: rest.slice(start + START.length, stop), highlighted: true });
    rest = rest.slice(stop + STOP.length);
  }

  return segments;
}
