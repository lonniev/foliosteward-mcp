import { useCallback, useEffect, useRef, useState } from "react";
import { onFolioRefresh } from "./folioRefresh.ts";
import {
  folioSessionInflight,
  forgetFolioSession,
  readFolioSession,
  rememberFolioInflight,
  writeFolioSession,
} from "./folioSession.ts";
import { classifyFolioFault, folioFailureMessage, type FolioFault } from "./mcp.ts";

export function useFolioLoad<T>(enabled: boolean, key: string, load: () => Promise<T>, failedAction = "This page could not be loaded.") {
  const loadRef = useRef(load);
  loadRef.current = load;
  const held = readFolioSession<T>(key);
  const [data, setData] = useState<T | null>(held?.data ?? null);
  const [fault, setFault] = useState<FolioFault | null>((held?.fault as FolioFault | null) ?? null);
  const [message, setMessage] = useState(held?.message ?? "");
  const [tick, setTick] = useState(0);
  const [fetching, setFetching] = useState(false);
  const faultRef = useRef<FolioFault | null>(null);
  faultRef.current = fault;
  const retry = useCallback(() => {
    forgetFolioSession(key);
    setTick((n) => n + 1);
  }, [key]);

  useEffect(() => onFolioRefresh(() => {
    if (faultRef.current === "unfunded") {
      forgetFolioSession(key);
      setTick((n) => n + 1);
    }
  }), [key]);

  useEffect(() => {
    const cached = readFolioSession<T>(key);
    if (cached && tick === 0) {
      setData(cached.data);
      setFault((cached.fault as FolioFault | null) ?? null);
      setMessage(cached.message);
      setFetching(false);
      return;
    }
    if (!enabled) {
      setFetching(false);
      return;
    }
    let cancelled = false;
    setFault(null);
    setMessage("");
    setFetching(true);
    const pending = folioSessionInflight<T>(key) ?? rememberFolioInflight(key, loadRef.current());
    pending
      .then((value) => {
        writeFolioSession(key, { data: value, fault: null, message: "" });
        if (cancelled) return;
        setData(value);
        setFault(null);
        setMessage("");
      })
      .catch((err: unknown) => {
        const nextFault = classifyFolioFault(err);
        const nextMessage = folioFailureMessage(err, failedAction);
        writeFolioSession(key, { data: null, fault: nextFault, message: nextMessage });
        if (cancelled) return;
        setData(null);
        setFault(nextFault);
        setMessage(nextMessage);
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, tick, failedAction]);

  return {
    data,
    fault,
    message,
    failed: fault != null,
    fetching: enabled && fetching,
    loading: enabled && data == null && fault == null,
    retry,
  };
}
