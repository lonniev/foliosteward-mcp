import { useId, useState } from "react";
import { X } from "lucide-react";
import { formatTag, suggestTags, tagKey, type TagCount, type TagMatch } from "../lib/tags.ts";

/** Compact tag filter: type to find a tag in use, pick it, and it sits in the field until removed. */
export function TagPicker({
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
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const options = suggestTags(tags, draft, selected);
  const current = open ? options[active] : undefined;

  function reset(nextOpen: boolean) {
    setDraft("");
    setActive(-1);
    setOpen(nextOpen);
  }

  function pick(tag: string) {
    onSelected([...selected, tag]);
    reset(false);
  }

  function move(step: number) {
    setOpen(true);
    if (!options.length) return;
    setActive(active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length);
  }

  return (
    <div className="tag-picker">
      <div className="tag-picker-box">
        <div className="field tag-picker-field">
          {selected.map((tag) => (
            <button
              key={tag}
              type="button"
              className="tag-chip tag-picker-held"
              aria-label={`Remove ${formatTag(tag)}`}
              onClick={() => onSelected(selected.filter((item) => tagKey(item) !== tagKey(tag)))}
            >
              {formatTag(tag)}
              <X size={12} aria-hidden="true" />
            </button>
          ))}
          <input
            role="combobox"
            aria-label="Filter by tag"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={current ? `${listId}-${active}` : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={selected.length ? "" : "#Tags"}
            value={draft}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => reset(false)}
            onChange={(event) => {
              setDraft(event.target.value);
              setActive(tagKey(event.target.value) ? 0 : -1);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                move(event.key === "ArrowDown" ? 1 : -1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (current) pick(current.tag);
              } else if (event.key === "Escape") {
                reset(false);
              } else if (event.key === "Backspace" && !draft && selected.length) {
                onSelected(selected.slice(0, -1));
              }
            }}
          />
        </div>
        <ul id={listId} role="listbox" aria-label="Tags" className="tag-picker-list" hidden={!open}>
          {options.map((item, index) => (
            <li
              key={item.tag}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              ref={index === active ? (node) => node?.scrollIntoView?.({ block: "nearest" }) : undefined}
              // Keep focus in the field, so the blur does not close the list before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(item.tag)}
            >
              <span>{formatTag(item.tag)}</span>
              <span className="chip-count">{item.count}</span>
            </li>
          ))}
          {options.length ? null : (
            <li role="presentation" className="muted">
              {tagKey(draft) ? "No matching tags" : "No more tags"}
            </li>
          )}
        </ul>
      </div>
      {selected.length > 1 ? (
        <select
          className="field tag-picker-match"
          aria-label="Match tags"
          value={match}
          onChange={(event) => onMatch(event.target.value as TagMatch)}
        >
          <option value="all">All tags</option>
          <option value="any">Any tag</option>
        </select>
      ) : null}
    </div>
  );
}
