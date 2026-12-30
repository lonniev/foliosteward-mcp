/** Bump every live folio load after credits land, so a stale unfunded error does not stick. */

let epoch = 0;
const listeners = new Set<() => void>();

export function folioRefreshEpoch(): number {
  return epoch;
}

export function bumpFolioRefresh(): void {
  epoch += 1;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* a listener error must not stop the rest */
    }
  }
}

export function onFolioRefresh(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
