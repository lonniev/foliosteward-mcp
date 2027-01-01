import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { folioSectionHref } from "./folioSections.ts";

export interface HoldingAddress {
  kind: "property" | "asset";
  id: string;
}

/** The Assets page, opened at one property or asset. The lens in use decides how it is shown. */
export function holdingHref({ kind, id }: HoldingAddress): string {
  return folioSectionHref("properties", new URLSearchParams({ open: `${kind}/${id}` }).toString());
}

export function readHoldingAddress(value: string | null): HoldingAddress | null {
  const [kind, id, ...rest] = (value ?? "").split("/");
  return (kind === "property" || kind === "asset") && id && !rest.length ? { kind, id } : null;
}

/** Open the record the address names once the page is ready, then drop it so closing the record stays closed. */
export function useOpenHolding(ready: boolean, open: (address: HoldingAddress) => void) {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("open");
  useEffect(() => {
    if (!ready || wanted == null) return;
    const address = readHoldingAddress(wanted);
    if (address) open(address);
    const next = new URLSearchParams(params);
    next.delete("open");
    setParams(next, { replace: true });
  }, [ready, wanted]);
}
