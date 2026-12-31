import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FOLIO_SECTIONS, folioSectionFromPath, folioSectionHref, type FolioSectionId } from "../lib/folioSections.ts";

export type FolioSectionCounts = Partial<Record<FolioSectionId, number>>;

const TUCKED_KEY = "foliosteward:side-nav-tucked";

/** Whether this reader has slid the section list away. Remembered in this browser. */
export function useTuckedNav(): [boolean, (next: boolean) => void] {
  const [tucked, setTucked] = useState(() => {
    try {
      return localStorage.getItem(TUCKED_KEY) === "1";
    } catch {
      return false;
    }
  });
  return [tucked, (next) => {
    setTucked(next);
    try {
      localStorage.setItem(TUCKED_KEY, next ? "1" : "0");
    } catch {
      /* preview storage may be unavailable */
    }
  }];
}

/** The section list. Give it onTuck and it can slide away to the left, leaving a small tab. */
export function FolioSideNav({
  counts,
  tucked = false,
  onTuck,
}: {
  counts?: FolioSectionCounts;
  tucked?: boolean;
  onTuck?: (next: boolean) => void;
}) {
  const { pathname, search } = useLocation();
  const current = folioSectionFromPath(pathname);

  return (
    <nav className="folio-side-nav" aria-label="Folio sections">
      <ul id="folio-side-list" className="folio-side-list">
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
      {onTuck ? (
        <button
          type="button"
          className="folio-side-tab"
          aria-expanded={!tucked}
          aria-controls="folio-side-list"
          aria-label={tucked ? "Show the section list" : "Hide the section list"}
          title={tucked ? "Show the section list" : "Hide the section list"}
          onClick={() => onTuck(!tucked)}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
            <path d={tucked ? "M5 2H2v12h3M7 4l4 4-4 4" : "M11 2h3v12h-3M9 4L5 8l4 4"} />
          </svg>
        </button>
      ) : null}
    </nav>
  );
}
