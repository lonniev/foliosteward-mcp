import { useCallback, useEffect, useRef, useState } from "react";
import { classifyFolioFault, type FolioFault } from "./mcp.ts";

export function useFolioLoad<T>(enabled: boolean, key: string, load: () => Promise<T>) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [data, setData] = useState<T | null>(null);
  const [fault, setFault] = useState<FolioFault | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setFault(null);
      return;
    }
    let cancelled = false;
    setFault(null);
    loadRef
      .current()
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setFault(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setData(null);
        setFault(classifyFolioFault(err));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, tick]);

  return {
    data,
    fault,
    failed: fault != null,
    loading: enabled && data == null && fault == null,
    retry: useCallback(() => setTick((n) => n + 1), []),
  };
}
