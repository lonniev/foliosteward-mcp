import { formatTag, tagKey, type TagCount, type TagMatch } from "../lib/tags.ts";

export function TagFilter({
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
  const on = new Set(selected.map(tagKey));
  return (
    <div className="tag-filter">
      <div className="nav-row wrap-row" role="group" aria-label="Filter by tag">
        <button
          type="button"
          className={selected.length === 0 ? "chip chip-on" : "chip"}
          onClick={() => onSelected([])}
        >
          All
        </button>
        {tags.map((item) => {
          const active = on.has(tagKey(item.tag));
          const label = formatTag(item.tag);
          return (
            <button
              key={item.tag}
              type="button"
              className={active ? "chip chip-on" : "chip"}
              aria-pressed={active}
              aria-label={`${label}, ${item.count}`}
              onClick={() => {
                onSelected(
                  active
                    ? selected.filter((tag) => tagKey(tag) !== tagKey(item.tag))
                    : [...selected, item.tag],
                );
              }}
            >
              {label}
              <span className="chip-count">{item.count}</span>
            </button>
          );
        })}
      </div>
      {selected.length > 1 ? (
        <div className="nav-row wrap-row" role="group" aria-label="Match tags">
          <button type="button" className={match === "all" ? "chip chip-on" : "chip"} onClick={() => onMatch("all")}>
            All tags
          </button>
          <button type="button" className={match === "any" ? "chip chip-on" : "chip"} onClick={() => onMatch("any")}>
            Any tag
          </button>
        </div>
      ) : null}
    </div>
  );
}
