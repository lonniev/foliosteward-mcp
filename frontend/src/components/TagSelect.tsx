import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { formatTag, suggestTags, tagKey, type TagCount, type TagMatch } from "../lib/tags.ts";

/** Up to this many tags the whole list is in view, and a search field would only be in the way. */
const SEARCH_FROM = 7;

/** One button that opens a list of tags to tick, as many as wanted. */
export function TagSelect({
  tags,
  selected,
  match,
  onSelected,
  onMatch,
}: {
  tags: TagCount[];
  selected: string[];
  match: TagMatch;
  onSelected: (tags: string[]) => void;
  onMatch: (match: TagMatch) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const on = new Set(selected.map(tagKey));
  const known = new Set(tags.map((item) => tagKey(item.tag)));
  // A ticked tag that no longer names anything must still be there to untick.
  const all = [...tags, ...selected.filter((tag) => !known.has(tagKey(tag))).map((tag) => ({ tag, count: 0 }))];
  const shown = suggestTags(all, typed);
  const summary = selected.length === 0 ? "Tags" : selected.length <= 2 ? selected.map(formatTag).join(", ") : `${selected.length} tags`;

  function close() {
    setOpen(false);
    setTyped("");
  }

  useEffect(() => {
    if (!open) return;
    // Safari does not focus a pressed button, so leaving is judged by where the press lands.
    const away = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]);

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
        aria-label={selected.length ? `Filter by tag: ${selected.map(formatTag).join(", ")}` : "Filter by tag"}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{summary}</span>
        <ChevronDown aria-hidden size={16} strokeWidth={1.5} />
      </button>
      <div id={panelId} className="tag-select-panel" role="group" aria-label="Tags" hidden={!open}>
        {all.length > SEARCH_FROM ? (
          <label className="tag-select-search">
            <Search aria-hidden size={16} strokeWidth={1.5} />
            <input
              type="search"
              aria-label="Find a tag"
              placeholder="Find a tag"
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
            const ticked = on.has(tagKey(item.tag));
            return (
              <label key={tagKey(item.tag)}>
                <input
                  type="checkbox"
                  className="sr-only"
                  aria-label={`${formatTag(item.tag)}, ${item.count}`}
                  checked={ticked}
                  onChange={() => onSelected(ticked ? selected.filter((tag) => tagKey(tag) !== tagKey(item.tag)) : [...selected, item.tag])}
                />
                <span className="tag-select-tick" aria-hidden="true">{ticked ? <Check size={14} strokeWidth={2} /> : null}</span>
                <span className="tag-select-name">{formatTag(item.tag)}</span>
                <span className="chip-count" aria-hidden="true">{item.count}</span>
              </label>
            );
          })}
          {shown.length ? null : <p className="muted">No matching tags</p>}
        </div>
        {selected.length ? (
          <div className="tag-select-foot">
            {selected.length > 1 ? (
              <select className="field" aria-label="Match tags" value={match} onChange={(event) => onMatch(event.target.value as TagMatch)}>
                <option value="all">Has all of them</option>
                <option value="any">Has any of them</option>
              </select>
            ) : <span />}
            <button type="button" className="tag-select-clear" onClick={() => { onSelected([]); trigger.current?.focus(); }}>Clear</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
