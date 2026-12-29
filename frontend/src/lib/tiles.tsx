/** FolioSteward names for the shared top-up tiles: a Cotswold estate, purse to seat. */

import type { DecorateTile } from "@tollbooth-dpyc/web/react";

const LOOKS: Record<number, { name: string; mark: string }> = {
  100: { name: "Cottage purse", mark: "🏡" },
  500: { name: "Still room", mark: "🕯️" },
  1_000: { name: "Manor chest", mark: "🗝️" },
  5_000: { name: "Estate account", mark: "🏇" },
  25_000: { name: "Family seat", mark: "🏰" },
};

export const decorateTile: DecorateTile = (sats) => {
  const look = LOOKS[sats];
  return look && { name: look.name, mark: <span aria-hidden>{look.mark}</span> };
};
