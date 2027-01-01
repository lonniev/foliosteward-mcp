export interface FolderStep {
  path: string;
  name: string;
  depth: number;
}

/** Every folder and the folders above it, each straight after its parent. */
export function folderTree(folders: string[]): FolderStep[] {
  const paths = new Set<string>();
  for (const folder of folders) {
    const parts = (folder || "").split("/").filter(Boolean);
    parts.forEach((_, index) => paths.add(`/${parts.slice(0, index + 1).join("/")}`));
  }
  return [...paths]
    .map((path) => path.split("/").slice(1))
    .sort((a, b) => {
      const at = a.findIndex((part, index) => part !== b[index]);
      return at < 0 ? a.length - b.length : a[at].localeCompare(b[at] ?? "", undefined, { numeric: true });
    })
    .map((parts) => ({ path: `/${parts.join("/")}`, name: parts[parts.length - 1], depth: parts.length - 1 }));
}
