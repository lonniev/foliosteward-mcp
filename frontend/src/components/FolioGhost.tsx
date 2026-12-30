import type { FolioLens } from "../lens.tsx";
import { ESTATE_SCENES } from "../lib/estateScenes.ts";
import { PEOPLE_PORTRAIT_SIZE, PEOPLE_PORTRAITS } from "../lib/peoplePortraits.ts";

const GHOST_ESTATE_PHOTOS = [
  ESTATE_SCENES.manor,
  ESTATE_SCENES.yacht,
  ESTATE_SCENES.jet,
  ESTATE_SCENES.coach,
  ESTATE_SCENES.oak,
  ESTATE_SCENES.falconer,
] as const;

function GhostEstatePhoto({ src }: { src: string }) {
  return (
    <img
      className="trophy-photo ghost-photo"
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      width={1152}
      height={864}
    />
  );
}

function GhostPortrait({ src }: { src: string }) {
  return (
    <img
      className="ghost-portrait people-portrait"
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      width={PEOPLE_PORTRAIT_SIZE}
      height={PEOPLE_PORTRAIT_SIZE}
    />
  );
}

function PeoplePrincipalGhost() {
  return (
    <div className="folio-ghost people-ghost people-gallery has-photos" aria-hidden="true">
      {PEOPLE_PORTRAITS.map((src) => (
        <article key={src} className="trophy-card ghost-card people-card">
          <GhostPortrait src={src} />
          <div className="trophy-body">
            <span className="ghost-bar short" />
            <span className="ghost-bar" />
            <div className="trophy-stats">
              <span className="ghost-bar short" />
              <span className="ghost-bar short" />
              <span className="ghost-chip" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function PeopleStewardGhost() {
  return (
    <div className="folio-ghost people-ghost" aria-hidden="true">
      <div className="ghost-toolbar">
        <span className="ghost-bar ghost-search" />
        <span className="ghost-chip" />
        <span className="ghost-chip" />
        <span className="ghost-chip" />
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th><span className="ghost-bar" /></th>
              <th><span className="ghost-bar short" /></th>
              <th><span className="ghost-bar short" /></th>
              <th><span className="ghost-bar short" /></th>
              <th />
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }, (_, index) => (
              <tr key={index}>
                <td><span className="ghost-bar" /></td>
                <td><span className="ghost-bar short" /></td>
                <td><span className="ghost-bar short" /></td>
                <td><span className="ghost-bar short" /></td>
                <td><span className="ghost-chip" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PeopleGhost({ lens }: { lens: FolioLens }) {
  return lens === "steward" ? <PeopleStewardGhost /> : <PeoplePrincipalGhost />;
}

/** Muted wireframe of the page. No names, values, or sample records. */
export function FolioGhost({ lens, kind = "folio" }: { lens: FolioLens; kind?: "folio" | "people" }) {
  if (kind === "people") return <PeopleGhost lens={lens} />;

  if (lens === "steward") {
    return (
      <div className="folio-ghost" aria-hidden="true">
        <div className="ghost-toolbar">
          <span className="ghost-bar ghost-search" />
          <span className="ghost-chip" />
          <span className="ghost-chip" />
          <span className="ghost-chip" />
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th><span className="ghost-bar" /></th>
                <th><span className="ghost-bar short" /></th>
                <th className="num"><span className="ghost-bar short" /></th>
                <th className="num"><span className="ghost-bar short" /></th>
                <th />
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, index) => (
                <tr key={index}>
                  <td><span className="ghost-bar" /></td>
                  <td><span className="ghost-bar short" /></td>
                  <td className="num"><span className="ghost-bar short" /></td>
                  <td className="num"><span className="ghost-bar short" /></td>
                  <td><span className="ghost-chip" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="folio-ghost trophy-carousel has-photos" aria-hidden="true">
      {GHOST_ESTATE_PHOTOS.map((src) => (
        <article key={src} className="trophy-card ghost-card">
          <GhostEstatePhoto src={src} />
          <div className="trophy-body">
            <span className="ghost-bar short" />
            <span className="ghost-bar" />
            <div className="trophy-stats">
              <span className="ghost-bar short" />
              <span className="ghost-bar short" />
              <span className="ghost-chip" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
