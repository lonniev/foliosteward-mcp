/**
 * The one cache of folio answers: TanStack Query, keyed by the tool and its arguments.
 * Every read in `mcp.ts` goes through it, so two components that need the same
 * answer share one paid call, and a reload within the tab reads from the browser.
 */

import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { removeOldestQuery, type PersistQueryClientOptions } from "@tanstack/react-query-persist-client";

/** How long an answer is shown without asking again. A save ends it sooner. */
export const FRESH_MS = 5 * 60_000;
const KEPT_MS = 12 * 60 * 60_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: FRESH_MS,
      gcTime: KEPT_MS,
      retry: false,
      // A refetch is a paid call, so only a stale answer on a page being looked at is read again.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

export function toolKey(tool: string, args?: Record<string, unknown>) {
  return args ? ["tool", tool, args] as const : ["tool", tool] as const;
}

export function viewKey(key: string) {
  return ["view", key] as const;
}

/** After a save: every held answer is read again the next time a page needs it. */
export async function markFolioChanged(tool?: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: tool ? toolKey(tool) : ["tool"], refetchType: "none" }),
    queryClient.invalidateQueries({ queryKey: ["view"], refetchType: "none" }),
  ]);
}

/** Sign-out, or another person signing in: nothing held is theirs. */
export function resetFolioCache(): void {
  queryClient.clear();
}

/** Tool answers ride along in the tab's session storage, so a reload pays for nothing still fresh. */
export function folioPersistOptions(npub: string): Omit<PersistQueryClientOptions, "queryClient"> {
  return {
    persister: createSyncStoragePersister({
      storage: window.sessionStorage,
      key: "foliosteward:answers",
      retry: removeOldestQuery,
    }),
    maxAge: KEPT_MS,
    buster: npub,
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => query.queryKey[0] === "tool" && query.state.status === "success",
    },
  };
}
