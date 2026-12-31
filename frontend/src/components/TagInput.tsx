import { useId, useMemo, useState } from "react";
import { formatTag, normalizeTag, parseTags, STARTER_TAGS, tagKey } from "../lib/tags.ts";

export function TagInput({
  value,
  onChange,
  suggestions = [],
  label = "Tags",
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  label?: string;
}) {
  const [draft, setDraft] = useState("");
  const listId = useId();
  const held = new Set(value.map(tagKey));
  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const tag of [...suggestions, ...STARTER_TAGS]) {
      const key = tagKey(tag);
      if (!key || seen.has(key) || held.has(key)) continue;
      seen.add(key);
      out.push(normalizeTag(tag));
    }
    const q = tagKey(draft);
    return q ? out.filter((tag) => tagKey(tag).includes(q)) : out;
  }, [draft, suggestions, value]);

  function add(raw: string) {
    const next = parseTags([...value, raw]);
    onChange(next);
    setDraft("");
  }

  return (
    <div className="tag-input form-span">
      <span className="tag-input-label">{label}</span>
      <div className="tag-list">
        {value.map((tag) => (
          <button
            key={tag}
            type="button"
            className="chip chip-on"
            onClick={() => onChange(value.filter((item) => tagKey(item) !== tagKey(tag)))}
            aria-label={`Remove ${formatTag(tag)}`}
          >
            {formatTag(tag)}
          </button>
        ))}
      </div>
      <input
        className="field"
        value={draft}
        list={listId}
        aria-label={label}
        placeholder="#Property"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            if (normalizeTag(draft)) add(draft);
          }
          if (event.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (normalizeTag(draft)) add(draft);
        }}
      />
      <datalist id={listId}>
        {options.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
      {options.length ? (
        <div className="nav-row wrap-row tag-suggest">
          {options.slice(0, 8).map((tag) => (
            <button key={tag} type="button" className="chip" onClick={() => add(tag)}>
              {formatTag(tag)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
