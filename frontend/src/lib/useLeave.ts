import { useEffect, useRef, type RefObject } from "react";

/** Calls back when a press or the focus lands outside an open panel. */
export function useLeave(box: RefObject<HTMLElement | null>, open: boolean, leave: () => void) {
  const latest = useRef(leave);
  latest.current = leave;
  useEffect(() => {
    if (!open) return;
    // Safari does not focus a pressed button, so leaving is judged by where the press lands.
    const away = (event: Event) => { if (!box.current?.contains(event.target as Node)) latest.current(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [box, open]);
}
