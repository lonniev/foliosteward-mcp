import { useEffect, useState } from "react";
import { nip05, nip19 } from "nostr-tools";
import { fetchProfile } from "@tollbooth-dpyc/web";

const asked = new Map<string, Promise<string>>();

/** The alias an npub gives itself on Nostr, only when that domain agrees the name is theirs. */
async function readAlias(npub: string): Promise<string> {
  const claimed = (await fetchProfile(npub))?.nip05?.trim() || "";
  if (!nip05.isNip05(claimed)) return "";
  const key = nip19.decode(npub);
  return key.type === "npub" && await nip05.isValid(key.data, claimed) ? claimed : "";
}

/** The alias saved here, else the one Nostr confirms, else nothing. */
export function useAlias(saved: string | undefined, npub: string): string {
  const [found, setFound] = useState("");
  useEffect(() => {
    setFound("");
    if (saved || !npub) return;
    let cancelled = false;
    const held = asked.get(npub) ?? readAlias(npub).catch(() => "");
    asked.set(npub, held);
    void held.then((alias) => { if (!cancelled) setFound(alias); });
    return () => { cancelled = true; };
  }, [saved, npub]);
  return saved || found;
}
