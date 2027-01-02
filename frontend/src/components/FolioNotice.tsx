import { Link } from "react-router-dom";
import { ESTATE_SCENES, type EstateScene } from "../lib/estateScenes.ts";
import { folioFaultCopy, type FolioFault } from "../lib/mcp.ts";
import { PEOPLE_PORTRAIT_SIZE } from "../lib/peoplePortraits.ts";

export type FolioKind = "live" | "empty" | "loading" | "demo" | "unavailable";

function EstateScenePhoto({ scene }: { scene: EstateScene }) {
  return (
    <img
      className="estate-scene"
      src={ESTATE_SCENES[scene]}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      width={1152}
      height={864}
    />
  );
}

export function FolioSource({ kind, noun = "folio" }: { kind: FolioKind; noun?: string }) {
  if (kind === "live") return <p className="muted folio-source">Live {noun}.</p>;
  if (kind === "loading") return <p className="muted folio-source">Opening the live {noun}…</p>;
  if (kind === "demo") return <p className="muted folio-source">Demo {noun} for visitors. Sign in to open the live folio.</p>;
  if (kind === "unavailable") return <p className="muted folio-source">Live {noun} unavailable.</p>;
  return <p className="muted folio-source">No {noun} yet.</p>;
}

export function FolioNotice({
  fault = "unreachable",
  onRetry,
  message,
}: {
  fault?: FolioFault | null;
  onRetry: () => void;
  scene?: EstateScene;
  message?: string;
}) {
  const kind = fault ?? "unreachable";
  return (
    <div className="folio-notice" role="alert">
      <div className="folio-notice-copy">
        <p>{message || folioFaultCopy(kind)}</p>
        {kind === "unfunded" ? (
          <Link to="/tollbooth" className="chip chip-accent">
            Buy credits
          </Link>
        ) : kind === "proof" ? (
          <span className="muted">Open Profile to sign in.</span>
        ) : (
          <button type="button" className="chip" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function folioKind(live: boolean, failed: boolean, loading: boolean, count = 0): FolioKind {
  if (failed) return "unavailable";
  if (loading) return "loading";
  if (live && count > 0) return "live";
  if (live) return "empty";
  return "loading";
}

export function EmptyState({
  title,
  action,
  scene,
  portrait,
}: {
  title: string;
  action?: { label: string; to?: string; onClick?: () => void };
  scale?: "hero" | "panel";
} & ({ scene: EstateScene; portrait?: never } | { scene?: never; portrait: string })) {
  return (
    <div className={portrait ? "empty-state has-scene compact has-portrait" : "empty-state has-scene compact"}>
      {portrait ? (
        <img
          className="empty-portrait"
          src={portrait}
          alt=""
          aria-hidden="true"
          loading="lazy"
          width={PEOPLE_PORTRAIT_SIZE}
          height={PEOPLE_PORTRAIT_SIZE}
        />
      ) : (
        <EstateScenePhoto scene={scene!} />
      )}
      <div className="empty-copy">
        <p>{title}</p>
        {action?.to ? (
          <Link to={action.to} className="chip chip-accent">
            {action.label}
          </Link>
        ) : action?.onClick ? (
          <button type="button" className="chip chip-accent" onClick={action.onClick}>
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
