import { useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { fundCrewMemberHref } from "../lib/deepLinks.ts";
import { FolioError, humanError, memberPurser, type MemberPurser } from "../lib/mcp.ts";
import { PeerConnect } from "./PeerConnect.tsx";

/** Fund shows Purser sponsorship and opens Purser. FolioSteward never moves sats. */
export function FundMember({ npub, name }: { npub: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [connect, setConnect] = useState(false);
  const [status, setStatus] = useState<MemberPurser | null>(null);

  async function load() {
    setOpen(true);
    setBusy(true);
    setNote("");
    setConnect(false);
    try {
      setStatus(await memberPurser(npub));
    } catch (err) {
      if (err instanceof FolioError && err.code === "purser_connect") setConnect(true);
      else setNote(err instanceof FolioError ? err.message : humanError(err));
    } finally {
      setBusy(false);
    }
  }

  if (!npub.trim()) {
    return (
      <span className="tab-with-tip">
        <button type="button" className="chip" disabled>
          Fund
        </button>
        <InfoTip label={`Why ${name} cannot be funded yet`} text="Purser funds a person by their npub." />
      </span>
    );
  }

  return (
    <div className="stack" style={{ marginTop: "0.45rem" }}>
      <button type="button" className="chip" onClick={() => void load()} disabled={busy}>
        Fund
      </button>
      {open ? (
        <div className="muted">
          {busy ? <p>Reading Purser…</p> : null}
          {status?.success ? (
            <p>
              {status.sponsored ? `Sponsored by ${status.org_name || "Purser"}.` : "Not sponsored in Purser yet."}{" "}
              FolioSteward never moves sats.
            </p>
          ) : null}
          {status && !status.success ? <p>{status.error || "Purser is not available. Try later."}</p> : null}
          {note ? <p>{note}</p> : null}
          {connect ? <PeerConnect peer="purser" onConnected={() => void load()} /> : null}
          <a className="chip" href={status?.href || fundCrewMemberHref(npub)} target="_blank" rel="noreferrer">
            Open Purser
          </a>
        </div>
      ) : null}
    </div>
  );
}
