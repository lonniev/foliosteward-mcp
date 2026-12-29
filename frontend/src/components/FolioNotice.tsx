import { FOLIO_UNREACHABLE } from "../lib/mcp.ts";

export type FolioKind = "live" | "sample" | "loading";

export function FolioSource({ kind, noun = "folio" }: { kind: FolioKind; noun?: string }) {
  if (kind === "live") return <p className="muted folio-source">Live {noun}.</p>;
  if (kind === "loading") return <p className="muted folio-source">Opening the live {noun}…</p>;
  return <p className="muted folio-source">Sample {noun}.</p>;
}

export function FolioNotice({ onRetry, sample = true }: { onRetry: () => void; sample?: boolean }) {
  return (
    <div className="folio-notice" role="alert">
      <p>
        {FOLIO_UNREACHABLE}
        {sample ? " Showing sample data until the live folio answers." : ""}
      </p>
      <button type="button" className="chip" onClick={onRetry}>
        Retry
      </button>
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
