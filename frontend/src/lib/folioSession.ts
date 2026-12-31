/** In-memory folio answers for this browser session. A reload starts empty. */

type SessionEntry = {
  data: unknown;
  fault: string | null;
  message: string;
};

const store = new Map<string, SessionEntry>();
const inflight = new Map<string, Promise<unknown>>();

export function readFolioSession<T>(key: string): SessionEntry & { data: T | null } | null {
  const hit = store.get(key);
  if (!hit) return null;
  return hit as SessionEntry & { data: T | null };
}

export function writeFolioSession(key: string, entry: SessionEntry): void {
  store.set(key, entry);
}

export function forgetFolioSession(key?: string): void {
  if (key) {
    store.delete(key);
    inflight.delete(key);
    return;
  }
  store.clear();
  inflight.clear();
}

/** Drop every held answer whose key starts this way, so the next look reads it again. */
export function forgetFolioSessions(prefix: string): void {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}

export function folioSessionInflight<T>(key: string): Promise<T> | null {
  return (inflight.get(key) as Promise<T> | undefined) ?? null;
}

export function rememberFolioInflight<T>(key: string, pending: Promise<T>): Promise<T> {
  inflight.set(key, pending);
  void pending.then(
    () => {
      if (inflight.get(key) === pending) inflight.delete(key);
    },
    () => {
      if (inflight.get(key) === pending) inflight.delete(key);
    },
  );
  return pending;
}
