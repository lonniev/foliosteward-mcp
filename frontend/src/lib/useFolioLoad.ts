import { useCallback, useEffect, useRef, useState } from "react";
import { onFolioRefresh } from "./folioRefresh.ts";
import { classifyFolioFault, folioFailureMessage, type FolioFault } from "./mcp.ts";

export function useFolioLoad<T>(enabled: boolean, key: string, load: () => Promise<T>, failedAction = "This page could not be loaded.") {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [data, setData] = useState<T | null>(null);
  const [fault, setFault] = useState<FolioFault | null>(null);
  const [message, setMessage] = useState("");
  const [tick, setTick] = useState(0);
  const faultRef = useRef<FolioFault | null>(null);
  faultRef.current = fault;
  const retry = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => onFolioRefresh(() => {
    if (faultRef.current === "unfunded") setTick((n) => n + 1);
  }), []);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setFault(null);
      setMessage("");
      return;
    }
    let cancelled = false;
    setFault(null);
    setMessage("");
    loadRef
      .current()
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setFault(null);
        setMessage("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setData(null);
        setFault(classifyFolioFault(err));
        setMessage(folioFailureMessage(err, failedAction));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, tick]);

  return {
    data,
    fault,
    message,
    failed: fault != null,
    loading: enabled && data == null && fault == null,
    retry,
  };
}
