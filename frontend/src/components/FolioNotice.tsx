import { Link } from "react-router-dom";
import { folioFaultCopy, type FolioFault } from "../lib/mcp.ts";

export type FolioKind = "live" | "sample" | "loading";

export function FolioSource({ kind, noun = "folio" }: { kind: FolioKind; noun?: string }) {
  if (kind === "live") return <p className="muted folio-source">Live {noun}.</p>;
  if (kind === "loading") return <p className="muted folio-source">Opening the live {noun}…</p>;
  return <p className="muted folio-source">Sample {noun}.</p>;
}

export function FolioNotice({
  fault = "unreachable",
  onRetry,
  sample = true,
}: {
  fault?: FolioFault | null;
  onRetry: () => void;
  sample?: boolean;
}) {
  const kind = fault ?? "unreachable";
  return (
    <div className="folio-notice" role="alert">
      <p>
        {folioFaultCopy(kind)}
        {sample ? " Showing sample data until the live folio answers." : ""}
      </p>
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

export function folioKind(signedIn: boolean, live: boolean, failed: boolean, loading: boolean): FolioKind {
  if (!signedIn) return "sample";
  if (live) return "live";
  if (failed) return "sample";
  if (loading) return "loading";
  return "sample";
}
