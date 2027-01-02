import { mergeTagCounts, STARTER_TAGS, type TagCount } from "../lib/tags.ts";
import { TagField } from "./TagField.tsx";

const STARTERS: TagCount[] = STARTER_TAGS.map((tag) => ({ tag, count: 0 }));

/** The tags of one record. Only its own tags show; the others are offered as the person types. */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  label = "Tags",
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags in use in the office. */
  suggestions?: TagCount[];
  label?: string;
}) {
  return (
    <div className="tag-input form-span">
      <span className="tag-input-label">{label}</span>
      <TagField
        create
        tags={mergeTagCounts(suggestions, STARTERS)}
        selected={value}
        onSelected={onChange}
        label={label}
        listLabel="Matching tags"
        placeholder={value.length ? "Add a tag" : "Type a tag, such as Property or Vehicle"}
      />
    </div>
  );
}
