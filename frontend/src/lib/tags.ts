export const STARTER_TAGS = [
  "Property",
  "Vehicle",
  "House",
  "Yacht",
  "Plane",
  "Auto",
  "Golf",
  "Falconry",
  "Fine art",
  "Boat",
  "Real estate",
] as const;

const CATEGORY_TAGS: Record<string, string> = {
  house: "House",
  yacht: "Yacht",
  plane: "Plane",
  auto: "Auto",
  golf: "Golf",
  falconry: "Falconry",
  fine_art: "Fine art",
  boat: "Boat",
  real_estate: "Real estate",
  property: "Property",
};

export type TagMatch = "all" | "any";

export interface TagCount {
  tag: string;
  count: number;
}

export function tagKey(value: string): string {
  return value.trim().replace(/^#/, "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function isPropertyTag(tags: readonly string[]): boolean {
  return tags.some((tag) => tagKey(tag) === "property");
}

export function normalizeTag(value: string): string {
  return value.trim().replace(/^#/, "").trim().replace(/\s+/g, " ");
}

export function parseTags(raw: unknown): string[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of values) {
    const tag = normalizeTag(String(item ?? ""));
    const key = tagKey(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

export function formatTag(tag: string): string {
  const text = normalizeTag(tag);
  return text ? `#${text}` : "";
}

export function tagsFromRecord(row: { tags?: unknown; category?: string }, kind: "property" | "asset"): string[] {
  if (Array.isArray(row.tags)) return parseTags(row.tags);
  if (kind === "property") return ["Property"];
  const category = (row.category || "").trim();
  if (!category) return [];
  const slug = category.toLowerCase().replace(/-/g, "_").replace(/ /g, "_");
  return [CATEGORY_TAGS[slug] ?? normalizeTag(category.replaceAll("_", " "))];
}

export function tagsMatch(held: string[], wanted: string[], match: TagMatch = "all"): boolean {
  if (!wanted.length) return true;
  const have = new Set(held.map(tagKey));
  const need = wanted.map(tagKey);
  return match === "any" ? need.some((tag) => have.has(tag)) : need.every((tag) => have.has(tag));
}

export function mergeTagCounts(...groups: Array<TagCount[] | undefined>): TagCount[] {
  const counts = new Map<string, TagCount>();
  for (const group of groups) {
    for (const item of group ?? []) {
      const key = tagKey(item.tag);
      if (!key) continue;
      const current = counts.get(key);
      if (current) current.count += item.count;
      else counts.set(key, { tag: item.tag, count: item.count });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function tagsInUse(rows: Array<{ tags?: string[] }>): TagCount[] {
  const counts = new Map<string, TagCount>();
  for (const row of rows) {
    const seen = new Set<string>();
    for (const tag of row.tags ?? []) {
      const key = tagKey(tag);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Tags in use that fit what was typed, leaving out those already held. A tag that starts with it comes first. */
export function suggestTags(tags: TagCount[], typed: string, held: string[] = []): TagCount[] {
  const q = tagKey(typed);
  const taken = new Set(held.map(tagKey));
  const fits = tags.filter((item) => !taken.has(tagKey(item.tag)) && tagKey(item.tag).includes(q));
  const starts = (item: TagCount) => tagKey(item.tag).startsWith(q);
  return [...fits.filter(starts), ...fits.filter((item) => !starts(item))];
}

export function serializeTags(tags: string[]): string {
  return parseTags(tags).join(", ");
}

export function categoryFromTags(tags: string[], fallback = ""): string {
  for (const tag of tags) {
    const slug = tagKey(tag).replace(/ /g, "_");
    if (CATEGORY_TAGS[slug] || slug === "property") return slug;
  }
  if (fallback) return fallback;
  return tags[0] ? tagKey(tags[0]).replace(/ /g, "_") : "asset";
}
