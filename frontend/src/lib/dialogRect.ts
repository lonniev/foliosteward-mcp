export type DialogRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const DIALOG_RECT_KEY = "foliosteward:dialog-rect";
export const MIN_DIALOG_WIDTH = 320;
export const MIN_DIALOG_HEIGHT = 280;
export const DIALOG_MARGIN = 12;

export function viewportSize(): { width: number; height: number } {
  if (typeof window === "undefined") return { width: 1024, height: 768 };
  const visual = window.visualViewport;
  return {
    width: Math.round(visual?.width || window.innerWidth),
    height: Math.round(visual?.height || window.innerHeight),
  };
}

export function defaultDialogRect(
  viewport = viewportSize(),
  wide = false,
  height = Math.round(viewport.height * 0.86),
): DialogRect {
  const width = Math.min(wide ? 832 : 640, Math.max(MIN_DIALOG_WIDTH, viewport.width - DIALOG_MARGIN * 2));
  height = Math.min(height, Math.max(MIN_DIALOG_HEIGHT, viewport.height - DIALOG_MARGIN * 2));
  return clampDialogRect(
    {
      x: Math.round((viewport.width - width) / 2),
      y: Math.round((viewport.height - height) / 2),
      width,
      height,
    },
    viewport,
  );
}

export function clampDialogRect(rect: DialogRect, viewport = viewportSize()): DialogRect {
  const maxWidth = Math.max(MIN_DIALOG_WIDTH, viewport.width - DIALOG_MARGIN * 2);
  const maxHeight = Math.max(MIN_DIALOG_HEIGHT, viewport.height - DIALOG_MARGIN * 2);
  const width = Math.min(Math.max(rect.width, MIN_DIALOG_WIDTH), maxWidth);
  const height = Math.min(Math.max(rect.height, MIN_DIALOG_HEIGHT), maxHeight);
  const x = Math.min(Math.max(rect.x, DIALOG_MARGIN), Math.max(DIALOG_MARGIN, viewport.width - width - DIALOG_MARGIN));
  const y = Math.min(Math.max(rect.y, DIALOG_MARGIN), Math.max(DIALOG_MARGIN, viewport.height - height - DIALOG_MARGIN));
  return { x, y, width, height };
}

export function readDialogRect(key = DIALOG_RECT_KEY, wide = false, height?: number): DialogRect {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DialogRect>;
      if (
        Number.isFinite(parsed.x) &&
        Number.isFinite(parsed.y) &&
        Number.isFinite(parsed.width) &&
        Number.isFinite(parsed.height)
      ) {
        return clampDialogRect({
          x: Number(parsed.x),
          y: Number(parsed.y),
          width: Number(parsed.width),
          height: Number(parsed.height),
        });
      }
    }
  } catch {
    /* private mode or bad JSON */
  }
  return defaultDialogRect(viewportSize(), wide, height);
}

/** First open is centered and clamped; a stored drag is kept only when it still fits. */
export function openDialogRect(key = DIALOG_RECT_KEY, wide = false, height?: number): DialogRect {
  return clampDialogRect(readDialogRect(key, wide, height));
}

export function writeDialogRect(rect: DialogRect, key = DIALOG_RECT_KEY): void {
  try {
    localStorage.setItem(key, JSON.stringify(clampDialogRect(rect)));
  } catch {
    /* private mode */
  }
}

export type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export function resizeDialogRect(
  start: DialogRect,
  edge: ResizeEdge,
  dx: number,
  dy: number,
  viewport = viewportSize(),
): DialogRect {
  let { x, y, width, height } = start;
  if (edge.includes("e")) width = start.width + dx;
  if (edge.includes("s")) height = start.height + dy;
  if (edge.includes("w")) {
    width = start.width - dx;
    x = start.x + dx;
  }
  if (edge.includes("n")) {
    height = start.height - dy;
    y = start.y + dy;
  }
  if (width < MIN_DIALOG_WIDTH) {
    if (edge.includes("w")) x -= MIN_DIALOG_WIDTH - width;
    width = MIN_DIALOG_WIDTH;
  }
  if (height < MIN_DIALOG_HEIGHT) {
    if (edge.includes("n")) y -= MIN_DIALOG_HEIGHT - height;
    height = MIN_DIALOG_HEIGHT;
  }
  return clampDialogRect({ x, y, width, height }, viewport);
}

export function moveDialogRect(start: DialogRect, dx: number, dy: number, viewport = viewportSize()): DialogRect {
  return clampDialogRect({ ...start, x: start.x + dx, y: start.y + dy }, viewport);
}
