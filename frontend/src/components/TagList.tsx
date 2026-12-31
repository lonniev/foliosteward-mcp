import { formatTag } from "../lib/tags.ts";

export function TagList({ tags, empty = "—" }: { tags: string[]; empty?: string }) {
  if (!tags.length) return <span className="muted">{empty}</span>;
  return (
    <span className="tag-list">
      {tags.map((tag) => (
        <span key={tag} className="tag-chip">
          {formatTag(tag)}
        </span>
      ))}
    </span>
  );
}
