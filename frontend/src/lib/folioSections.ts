export const FOLIO_SECTIONS = [
  { id: "properties", path: "/folio/properties", label: "Assets" },
  { id: "schedule", path: "/folio/schedule", label: "Schedule" },
  { id: "tasks", path: "/folio/tasks", label: "Tasks" },
  { id: "sops", path: "/folio/sops", label: "SOPs" },
  { id: "budgets", path: "/folio/budgets", label: "Budgets" },
  { id: "renewals", path: "/folio/renewals", label: "Renewals" },
  { id: "commissions", path: "/folio/commissions", label: "Commissions" },
  { id: "purser", path: "/folio/purser", label: "Purser" },
] as const;

export type FolioSectionId = (typeof FOLIO_SECTIONS)[number]["id"];

export const DEFAULT_FOLIO_SECTION: FolioSectionId = "properties";

const SECTION_IDS = new Set<string>(FOLIO_SECTIONS.map((section) => section.id));

export function isFolioSectionId(value: string | undefined): value is FolioSectionId {
  return Boolean(value && SECTION_IDS.has(value));
}

/** Sections that are now part of another one, so old links still land. */
export function movedSection(value: string | undefined): FolioSectionId | undefined {
  return value === "work-orders" || value === "assignments" ? "tasks" : undefined;
}

export function folioSectionById(id: FolioSectionId) {
  return FOLIO_SECTIONS.find((section) => section.id === id) ?? FOLIO_SECTIONS[0];
}

/** Signed-in Folio lives at `/` and under `/folio`. */
export function isFolioPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/folio" || pathname.startsWith("/folio/");
}

export function folioSectionFromPath(pathname: string): FolioSectionId {
  if (pathname === "/" || pathname === "/folio" || pathname === "/folio/") return DEFAULT_FOLIO_SECTION;
  const match = pathname.match(/^\/folio\/([^/]+)\/?$/);
  return isFolioSectionId(match?.[1]) ? match[1] : DEFAULT_FOLIO_SECTION;
}

export function folioSectionHref(id: FolioSectionId, search = ""): string {
  const path = folioSectionById(id).path;
  if (!search) return path;
  return `${path}${search.startsWith("?") ? search : `?${search}`}`;
}
