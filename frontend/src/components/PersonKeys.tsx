import { shortNpub } from "@tollbooth-dpyc/web";
import { useAlias } from "../lib/nostrAlias.ts";

/** Who a person is on Nostr: their alias, if they have one, over their npub. */
export function PersonKeys({ nip05, npub, short = false }: { nip05?: string; npub: string; short?: boolean }) {
  const alias = useAlias(nip05, npub);
  if (!alias && !npub) return null;
  return (
    <div className="person-keys">
      {alias ? <div>{alias}</div> : null}
      {npub ? <div className="mono" title={npub}>{short ? shortNpub(npub) : npub}</div> : null}
    </div>
  );
}
