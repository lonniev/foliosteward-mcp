import { useCallback, useEffect, useRef, useState } from "react";

export function useFolioLoad<T>(enabled: boolean, key: string, load: () => Promise<T>) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    loadRef
      .current()
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setFailed(false);
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, tick]);

  return {
    data,
    failed,
    loading: enabled && data == null && !failed,
    retry: useCallback(() => setTick((n) => n + 1), []),
  };
}
