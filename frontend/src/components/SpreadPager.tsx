import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useSwipeable } from "react-swipeable";

const FAR_PX = 80;
const FLICK_PX = 40;
const FLICK_SPEED = 0.3;
/** A swipe that begins this near the glass edge is the browser's own back or forward. */
const EDGE_PX = 24;

/** Fields, cards, maps and anything that itself scrolls sideways keep the gesture. */
function keepsTheGesture(target: EventTarget | null, within: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [contenteditable], [role=dialog], dialog, iframe, .leaflet-container")) return true;
  for (let box: Element | null = target; box && box !== within; box = box.parentElement) {
    if (box.scrollWidth > box.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(box).overflowX)) return true;
  }
  return false;
}

/** The open page, with the ones either side of it a swipe or a press away. */
export function SpreadPager({
  one,
  many,
  id,
  name,
  position,
  total,
  previous,
  next,
  onStep,
  onClose,
  lead,
  children,
}: {
  /** What one page is, and several: "asset", "assets". */
  one: string;
  many: string;
  id: string;
  name: string;
  position: number;
  total: number;
  previous?: string;
  next?: string;
  onStep: (by: -1 | 1) => void;
  /** Left out where the pages are the whole view, with no list behind them. */
  onClose?: () => void;
  /** What stands at the left of the bar instead of the way back. */
  lead?: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const tracking = useRef(false);
  const [from, setFrom] = useState<"left" | "right" | null>(null);

  function follow(px: number | null) {
    if (sheet.current) sheet.current.style.transform = px == null ? "" : `translateX(${px}px)`;
    // Kept off the section list beside it, and only while it moves, so no dialog is ever cut.
    if (box.current) box.current.style.clipPath = px == null ? "" : "inset(-100vh -1rem)";
  }
  function step(by: -1 | 1) {
    setFrom(by > 0 ? "right" : "left");
    onStep(by);
  }
  const swipe = useSwipeable({
    onSwipeStart: ({ event, absX, absY, initial }) => {
      tracking.current = absX > absY
        && initial[0] > EDGE_PX && initial[0] < window.innerWidth - EDGE_PX
        && (window.visualViewport?.scale ?? 1) < 1.05
        && !keepsTheGesture(event.target, box.current);
    },
    onSwiping: ({ deltaX }) => {
      if (!tracking.current) return;
      // The page leans after the finger, and barely moves where there is nothing further on.
      follow(deltaX * ((deltaX < 0 ? next : previous) ? 0.5 : 0.12));
    },
    onSwiped: ({ deltaX, absX, absY, velocity }) => {
      if (!tracking.current) return;
      const meant = absX > absY * 1.5 && (absX >= FAR_PX || (absX >= FLICK_PX && velocity >= FLICK_SPEED));
      if (meant && deltaX < 0 && next) step(1);
      if (meant && deltaX > 0 && previous) step(-1);
    },
    onTouchEndOrOnMouseUp: () => {
      tracking.current = false;
      follow(null);
    },
  });

  return (
    <div
      className="asset-pager stack"
      ref={(element) => { box.current = element; swipe.ref(element); }}
      onTouchCancel={() => { tracking.current = false; follow(null); }}
    >
      <div className="asset-pager-bar">
        {onClose ? (
          <button type="button" className="spread-back" onClick={onClose}>
            <span aria-hidden="true">←</span> All {many}
          </button>
        ) : null}
        {lead}
        {total > 1 ? (
          <div className="asset-pager-steps" role="group" aria-label={`Other ${many}`}>
            <button
              type="button"
              aria-label={previous ? `Previous ${one}, ${previous}` : `Previous ${one}`}
              aria-disabled={!previous}
              onClick={() => { if (previous) step(-1); }}
            >
              <ChevronLeft aria-hidden size={20} strokeWidth={1.5} />
            </button>
            <span aria-live="polite">
              <span className="sr-only">{name}, </span>{position} of {total}
            </span>
            <button
              type="button"
              aria-label={next ? `Next ${one}, ${next}` : `Next ${one}`}
              aria-disabled={!next}
              onClick={() => { if (next) step(1); }}
            >
              <ChevronRight aria-hidden size={20} strokeWidth={1.5} />
            </button>
          </div>
        ) : null}
      </div>
      <div ref={sheet} className="asset-pager-sheet">
        <div key={id} className={from ? `is-from-${from}` : undefined}>{children}</div>
      </div>
    </div>
  );
}
