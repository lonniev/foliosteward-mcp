import { useCallback } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { queryClient, viewKey } from "./folioQuery.ts";
import { classifyFolioFault, folioFailureMessage } from "./mcp.ts";

/**
 * What one part of a page needs, read through the shared cache.
 * The reads inside `load` are cached by tool and arguments, so running it again is free while they are fresh.
 */
export function useFolioLoad<T>(enabled: boolean, key: string, load: () => Promise<T>, failedAction = "This page could not be loaded.") {
  const query = useQuery<T>({
    queryKey: viewKey(key),
    queryFn: () => load(),
    enabled,
    // A page turned or a filter changed keeps what is on screen until the next answer arrives.
    placeholderData: keepPreviousData,
    // A failure stays on the page until Retry, or until credits land.
    retryOnMount: false,
  }, queryClient);
  const { refetch } = query;
  const retry = useCallback(() => { void refetch(); }, [refetch]);
  const fault = query.isError ? classifyFolioFault(query.error) : null;
  const data = query.isError ? null : query.data ?? null;

  return {
    data,
    fault,
    message: query.isError ? folioFailureMessage(query.error, failedAction) : "",
    failed: fault != null,
    fetching: enabled && query.isFetching,
    loading: enabled && data == null && fault == null,
    retry,
  };
}

/** After credits land: every part that failed for want of them is read again. */
export function retryUnfunded(): Promise<void> {
  return queryClient.resetQueries({
    queryKey: ["view"],
    predicate: (query) => query.state.status === "error" && classifyFolioFault(query.state.error) === "unfunded",
  });
}
