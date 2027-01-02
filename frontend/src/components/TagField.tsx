import { useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { formatTag, normalizeTag, parseTags, suggestTags, tagKey, type TagCount } from "../lib/tags.ts";

/** One field that holds the chosen tags and offers others that fit what is typed. It never lists the rest on the page. */
export function TagField({
  tags,
  selected,
  onSelected,
  label,
  listLabel,
  placeholder,
  create = false,
}: {
  /** Tags to offer. */
  tags: TagCount[];
  selected: string[];
  onSelected: (tags: string[]) => void;
  label: string;
  listLabel: string;
  placeholder: string;
  /** For a form: a tag nobody has used yet can be added, and nothing is offered until something is typed. */
  create?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const typed = tagKey(draft);
  const held = selected.some((tag) => tagKey(tag) === typed);
  const matches = suggestTags(tags, draft, selected);
  const fresh = create && typed && !held && !matches.some((item) => tagKey(item.tag) === typed);
  const options = [
    ...matches.map((item) => ({ ...item, fresh: false })),
    ...(fresh ? [{ tag: normalizeTag(draft), count: 0, fresh: true }] : []),
  ];
  const shown = open && (!create || Boolean(typed));
  const current = shown ? options[active] : undefined;

  function reset() {
    setDraft("");
    setActive(-1);
    setOpen(false);
  }

  function pick(tag: string) {
    onSelected([...selected, tag]);
    reset();
  }

  /** Adds the words as typed, in the spelling already in use where there is one. */
  function addTyped() {
    const known = new Map(tags.map((item) => [tagKey(item.tag), item.tag]));
    const added = parseTags(draft).map((tag) => known.get(tagKey(tag)) ?? tag);
    const next = parseTags([...selected, ...added]);
    if (next.length > selected.length) onSelected(next);
    reset();
  }

  function move(step: number) {
    setOpen(true);
    if (!options.length) return;
    setActive(active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length);
  }

  return (
    <div className="tag-picker-box">
      <div
        className="field tag-picker-field"
        onClick={(event) => { if (event.target === event.currentTarget) input.current?.focus(); }}
      >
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
          ref={input}
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={placeholder}
          value={draft}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => (create ? addTyped() : reset())}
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
              else if (create) addTyped();
            } else if (event.key === "," && create) {
              event.preventDefault();
              addTyped();
            } else if (event.key === "Escape" && shown) {
              // Close the list, not the dialog around it.
              event.stopPropagation();
              reset();
            } else if (event.key === "Backspace" && !draft && selected.length) {
              onSelected(selected.slice(0, -1));
            }
          }}
        />
      </div>
      <ul id={listId} role="listbox" aria-label={listLabel} className="tag-picker-list" hidden={!shown}>
        {options.map((item, index) => (
          <li
            key={item.fresh ? "fresh" : item.tag}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            ref={index === active ? (node) => node?.scrollIntoView?.({ block: "nearest" }) : undefined}
            // Keep focus in the field, so the blur does not close the list before the click lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(item.tag)}
          >
            <span>{item.fresh ? `New tag ${formatTag(item.tag)}` : formatTag(item.tag)}</span>
            {item.count ? <span className="chip-count">{item.count}</span> : null}
          </li>
        ))}
        {options.length ? null : (
          <li role="presentation" className="muted">
            {typed ? (held ? "Already added" : "No matching tags") : "No more tags"}
          </li>
        )}
      </ul>
    </div>
  );
}
