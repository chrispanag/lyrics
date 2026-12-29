import {
  type MouseEvent,
  type RefObject,
  type SyntheticEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export function modalIsOpen(): boolean {
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    if (dialog.matches(":modal")) return true;
  }
  return false;
}

export const FIELDS = "input, textarea, select, [contenteditable]";

interface DialogProps {
  ref: RefObject<HTMLDialogElement | null>;
  onClose: (event: SyntheticEvent<HTMLDialogElement>) => void;
  onClick: (event: MouseEvent<HTMLDialogElement>) => void;
}

function scrollsY(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const { overflowY } = getComputedStyle(el);
  return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight;
}

function scrollerFor(target: EventTarget | null, dialog: HTMLDialogElement): HTMLElement | null {
  if (target instanceof Element && dialog.contains(target)) {
    for (let el: Element | null = target; el && el !== dialog; el = el.parentElement) {
      if (scrollsY(el)) return el;
    }
  }
  for (const el of dialog.querySelectorAll("*")) {
    if (scrollsY(el)) return el;
  }
  return null;
}

function useHomeEndInside(open: boolean, ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Home" && event.key !== "End") return;
      if (event.defaultPrevented || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(FIELDS)) return;
      event.preventDefault();
      const scroller = scrollerFor(event.target, dialog);
      scroller?.scrollTo({ top: event.key === "Home" ? 0 : scroller.scrollHeight });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, ref]);
}

export function useDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): [DialogProps, boolean] {
  const ref = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  const wanted = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;

    wanted.current = true;
    dialog.showModal();
    setShown(true);

    return () => {
      wanted.current = false;
      setShown(false);
      if (dialog.open) dialog.close();
    };
  }, [open]);

  useHomeEndInside(open, ref);

  const props: DialogProps = {
    ref,
    onClose: (event) => {
      if (wanted.current && !event.currentTarget.open) onClose();
    },
    onClick: (event) => {
      if (event.target instanceof Element && event.target.hasAttribute("data-dialog-dismiss")) {
        event.currentTarget.close();
      }
    },
  };
  return [props, open && shown];
}
