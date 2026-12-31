import { useState } from "react";
import { FolioError, humanError, peerConnect, peerConnectFinish, type PeerService } from "../lib/mcp.ts";

const NAMES: Record<PeerService, string> = { goodearth: "GoodEarth", homedata: "HomeData", purser: "Purser", taskbooth: "TaskBooth" };

function problemText(err: unknown): string {
  return err instanceof FolioError ? err.message : humanError(err);
}

/** Connect your npub at a peer: it sends one Nostr message, you approve it, then Done. */
export function PeerConnect({
  peer,
  officeId = "",
  onConnected,
}: {
  peer: PeerService;
  officeId?: string;
  onConnected?: () => void;
}) {
  const name = NAMES[peer];
  const [phrase, setPhrase] = useState("");
  const [relays, setRelays] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function start() {
    setBusy(true);
    setProblem("");
    try {
      const started = await peerConnect(peer, officeId);
      setPhrase(started.phrase);
      setRelays(started.relays?.length ? started.relays : started.relay ? [started.relay] : []);
    } catch (err) {
      setProblem(problemText(err));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setProblem("");
    try {
      await peerConnectFinish(peer, phrase, officeId);
      setPhrase("");
      setRelays([]);
      onConnected?.();
    } catch (err) {
      setProblem(problemText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="peer-connect">
      {phrase ? (
        <>
          <p className="muted" style={{ margin: 0 }}>
            {name} sent you a Nostr message. Approve it in your Nostr client, then choose Done.
            {phrase ? ` Phrase: ${phrase}.` : ""}
            {relays.length ? ` Relays: ${relays.join(", ")}.` : ""}
          </p>
          <button type="button" className="chip chip-accent" onClick={() => void finish()} disabled={busy}>
            Done
          </button>
        </>
      ) : (
        <button type="button" className="chip chip-accent" onClick={() => void start()} disabled={busy}>
          Connect {name}
        </button>
      )}
      {problem ? (
        <p role="alert" className="muted" style={{ margin: 0 }}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}
