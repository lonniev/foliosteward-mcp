import { Check, ChevronDown, Search } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { tagKey } from "../lib/tags.ts";
import { useLeave } from "../lib/useLeave.ts";

/** Up to this many choices the whole list is in view, and a search field would only be in the way. */
const SEARCH_FROM = 7;

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

/** One button that opens a list of choices to tick, as many as wanted. */
export function FilterSelect({
  noun,
  plural,
  title,
  options,
  selected,
  onSelected,
  extra,
}: {
  /** What one choice is, as in "Filter by asset". */
  noun: string;
  /** Several of them, as in "3 assets". */
  plural: string;
  /** What the button reads while nothing is ticked. */
  title: string;
  options: FilterOption[];
  selected: string[];
  onSelected: (values: string[]) => void;
  /** Sits beside Clear while more than one choice is ticked. */
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const on = new Set(selected);
  const q = tagKey(typed);
  const fits = options.filter((item) => tagKey(item.label).includes(q));
  const starts = (item: FilterOption) => tagKey(item.label).startsWith(q);
  const shown = [...fits.filter(starts), ...fits.filter((item) => !starts(item))];
  const names = selected.map((value) => options.find((item) => item.value === value)?.label).filter(Boolean).join(", ");

  function close() {
    setOpen(false);
    setTyped("");
  }

  useLeave(box, open, close);

  return (
    <div
      ref={box}
      className="tag-select"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        close();
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={selected.length ? "field tag-select-trigger is-set" : "field tag-select-trigger"}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={selected.length ? `Filter by ${noun}: ${names}` : `Filter by ${noun}`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{selected.length === 0 ? title : selected.length <= 2 ? names : `${selected.length} ${plural}`}</span>
        <ChevronDown aria-hidden size={16} strokeWidth={1.5} />
      </button>
      <div id={panelId} className="tag-select-panel" role="group" aria-label={title} hidden={!open}>
        {options.length > SEARCH_FROM ? (
          <label className="tag-select-search">
            <Search aria-hidden size={16} strokeWidth={1.5} />
            <input
              type="search"
              aria-label={`Find a ${noun}`}
              placeholder={`Find a ${noun}`}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
        ) : null}
        <div className="tag-select-list">
          {shown.map((item) => {
            const ticked = on.has(item.value);
            return (
              <label key={item.value}>
                <input
                  type="checkbox"
                  className="sr-only"
                  aria-label={`${item.label}, ${item.count}`}
                  checked={ticked}
                  onChange={() => onSelected(ticked ? selected.filter((value) => value !== item.value) : [...selected, item.value])}
                />
                <span className="tag-select-tick" aria-hidden="true">{ticked ? <Check size={14} strokeWidth={2} /> : null}</span>
                <span className="tag-select-name">{item.label}</span>
                <span className="chip-count" aria-hidden="true">{item.count}</span>
              </label>
            );
          })}
          {shown.length ? null : <p className="muted">No matching {plural}</p>}
        </div>
        {selected.length ? (
          <div className="tag-select-foot">
            {selected.length > 1 && extra ? extra : <span />}
            <button type="button" className="tag-select-clear" onClick={() => { onSelected([]); trigger.current?.focus(); }}>Clear</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
