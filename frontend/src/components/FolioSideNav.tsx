import { Link, useLocation } from "react-router-dom";
import { FOLIO_SECTIONS, folioSectionFromPath, folioSectionHref, type FolioSectionId } from "../lib/folioSections.ts";

export type FolioSectionCounts = Partial<Record<FolioSectionId, number>>;

export function FolioSideNav({ counts }: { counts?: FolioSectionCounts }) {
  const { pathname, search } = useLocation();
  const current = folioSectionFromPath(pathname);

  return (
    <nav className="folio-side-nav" aria-label="Folio sections">
      <ul className="folio-side-list">
        {FOLIO_SECTIONS.map((section) => {
          const count = counts?.[section.id];
          const active = current === section.id;
          return (
            <li key={section.id}>
              <Link
                to={folioSectionHref(section.id, search)}
                className={active ? "folio-side-link is-active" : "folio-side-link"}
                aria-current={active ? "page" : undefined}
              >
                <span className="folio-side-label">{section.label}</span>
                {count == null ? null : <span className="folio-side-count">{count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
