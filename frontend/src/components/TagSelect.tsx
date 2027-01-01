import { FilterSelect } from "./FilterSelect.tsx";
import { formatTag, tagKey, type TagCount, type TagMatch } from "../lib/tags.ts";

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
  const known = new Set(tags.map((item) => tagKey(item.tag)));
  // A ticked tag that no longer names anything must still be there to untick.
  const all = [...tags, ...selected.filter((tag) => !known.has(tagKey(tag))).map((tag) => ({ tag, count: 0 }))];
  const named = new Map(all.map((item) => [tagKey(item.tag), item.tag]));
  return (
    <FilterSelect
      noun="tag"
      plural="tags"
      title="Tags"
      options={all.map((item) => ({ value: tagKey(item.tag), label: formatTag(item.tag), count: item.count }))}
      selected={selected.map(tagKey)}
      onSelected={(keys) => onSelected(keys.map((key) => named.get(key) ?? key))}
      extra={(
        <select className="field" aria-label="Match tags" value={match} onChange={(event) => onMatch(event.target.value as TagMatch)}>
          <option value="all">Has all of them</option>
          <option value="any">Has any of them</option>
        </select>
      )}
    />
  );
}
