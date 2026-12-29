import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { SearchField } from "./SearchField";
import { SearchHeader } from "./SearchHeader";
import { usePageLoaded } from "@/lib/usePageLoaded";

const loadSearch = () => import("./SongSearch").then((m) => ({ default: m.SongSearch }));
const SearchBox = lazy(loadSearch);

export function SongSearchAbove() {
  const slot = useRef<HTMLDivElement>(null);
  const loaded = usePageLoaded();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = slot.current;
    if (!element || !loaded) return;
    const measure = () => setVisible(getComputedStyle(element).display !== "none");
    const observer = new ResizeObserver(measure);
    observer.observe(element.closest("main") ?? document.documentElement);
    measure();
    return () => observer.disconnect();
  }, [loaded]);
  const placeholder = (
    <SearchHeader>
      <SearchField value="" onChange={() => {}} disabled />
    </SearchHeader>
  );
  return (
    <div ref={slot} className="contents max-md:hidden @3xl/app:hidden">
      <Suspense fallback={placeholder}>{visible ? <SearchBox /> : placeholder}</Suspense>
    </div>
  );
}
