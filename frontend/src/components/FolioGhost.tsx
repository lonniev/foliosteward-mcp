import type { ReactNode } from "react";
import { GhostedPreview } from "@tollbooth-dpyc/web/react";
import type { FolioLens } from "../lens.tsx";
import { ESTATE_SCENES } from "../lib/estateScenes.ts";
import { PEOPLE_PORTRAITS } from "../lib/peoplePortraits.ts";
import { GHOST_FOLIO, GHOST_PEOPLE, GHOST_PEOPLE_TABLE, GHOST_TABLE } from "../lib/tableUi.ts";

const GHOST_ESTATE_PHOTOS = [
  ESTATE_SCENES.manor,
  ESTATE_SCENES.yacht,
  ESTATE_SCENES.jet,
  ESTATE_SCENES.coach,
  ESTATE_SCENES.oak,
  ESTATE_SCENES.falconer,
] as const;

/**
 * FolioSteward preview art for GhostedPreview. The shared sketch owns the
 * muted gallery/table; this adapter only names the estate photos, portraits,
 * and which lens is a table. The banner is the live Load or Buy credits action.
 */
export function FolioGhost({
  lens,
  kind = "folio",
  banner,
}: {
  lens: FolioLens;
  kind?: "folio" | "people";
  banner?: ReactNode;
}) {
  if (kind === "people" && lens !== "steward") {
    return (
      <GhostedPreview
        banner={banner}
        mode="gallery"
        images={PEOPLE_PORTRAITS}
        objectPosition="center top"
        aspectRatio="4 / 5"
        classNames={GHOST_PEOPLE}
      />
    );
  }

  if (lens === "steward" || kind === "people") {
    return (
      <GhostedPreview
        banner={banner}
        mode="table"
        columns={5}
        rows={6}
        classNames={kind === "people" ? GHOST_PEOPLE_TABLE : GHOST_TABLE}
      />
    );
  }

  return (
    <GhostedPreview
      banner={banner}
      mode="gallery"
      images={GHOST_ESTATE_PHOTOS}
      aspectRatio="4 / 3"
      classNames={GHOST_FOLIO}
    />
  );
}

export function LoadAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="chip chip-accent" onClick={onClick}>
      {label}
    </button>
  );
}
