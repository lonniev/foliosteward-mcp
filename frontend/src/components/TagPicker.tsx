import type { TagCount, TagMatch } from "../lib/tags.ts";
import { TagField } from "./TagField.tsx";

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
  return (
    <div className="tag-picker">
      <TagField
        tags={tags}
        selected={selected}
        onSelected={onSelected}
        label="Filter by tag"
        listLabel="Tags"
        placeholder={selected.length ? "" : "#Tags"}
      />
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
