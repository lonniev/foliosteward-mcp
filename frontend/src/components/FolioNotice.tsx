import { Link } from "react-router-dom";
import { folioFaultCopy, type FolioFault } from "../lib/mcp.ts";

export type FolioKind = "live" | "empty" | "loading" | "demo" | "unavailable";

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
}: {
  fault?: FolioFault | null;
  onRetry: () => void;
}) {
  const kind = fault ?? "unreachable";
  return (
    <div className="folio-notice" role="alert">
      <p>{folioFaultCopy(kind)}</p>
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
}: {
  title: string;
  action?: { label: string; to?: string; onClick?: () => void };
}) {
  return (
    <div className="empty-state">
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
  );
}
