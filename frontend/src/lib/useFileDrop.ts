import { useCallback, useEffect, useRef, useState } from "react";

type Drag = Pick<DragEvent, "dataTransfer" | "preventDefault" | "defaultPrevented">;

/** A browser repeats dragover at least this often while a file is held over the page. */
const STILL_OVER_MS = 450;

function useOver(): [boolean, (on: boolean) => void] {
  const [over, setOver] = useState(false);
  const timer = useRef(0);
  const mark = useCallback((on: boolean) => {
    window.clearTimeout(timer.current);
    // Safari does not say where a drag went when it leaves, so its silence is what ends it.
    if (on) timer.current = window.setTimeout(() => setOver(false), STILL_OVER_MS);
    setOver(on);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [over, mark];
}

function dragHandlers(enabled: boolean, mark: (on: boolean) => void, onFiles: (files: File[]) => void) {
  return {
    onDragOver(event: Drag) {
      // Something further in has already taken it.
      if (event.defaultPrevented || !enabled || !event.dataTransfer?.types.includes("Files")) return mark(false);
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      mark(true);
    },
    onDrop(event: Drag) {
      mark(false);
      if (event.defaultPrevented || !enabled || !event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      const files = [...event.dataTransfer.files];
      if (files.length) onFiles(files);
    },
  };
}

/** Lets one part of the page take a dropped file. The innermost part that wants it gets it. */
export function useFileDrop(enabled: boolean, onFiles: (files: File[]) => void) {
  const [over, mark] = useOver();
  return { over: over && enabled, dropProps: dragHandlers(enabled, mark, onFiles) };
}

/** A file dropped anywhere else. Without this the browser would leave the page to show the file. */
export function usePageDrop(enabled: boolean, onFiles: (files: File[]) => void): boolean {
  const [over, mark] = useOver();
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    const { onDragOver, onDrop } = dragHandlers(enabled, mark, (files) => latest.current(files));
    const swallow = (event: DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
    };
    const over = (event: DragEvent) => { onDragOver(event); swallow(event); };
    const drop = (event: DragEvent) => { onDrop(event); swallow(event); };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [enabled, mark]);
  return over && enabled;
}
