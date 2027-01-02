import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { tourTarget } from "@tollbooth-dpyc/web/react";

export type FolioLens = "principal" | "steward";

export const LENS_KEY = "foliosteward:lens";

export function readFolioLens(search: string, stored: string | null): FolioLens {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("lens");
  if (query === "steward" || query === "principal") return query;
  if (stored === "steward" || stored === "principal") return stored;
  return "principal";
}

function storedLens(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(LENS_KEY);
  } catch {
    return null;
  }
}

function persistLens(lens: FolioLens) {
  try {
    localStorage.setItem(LENS_KEY, lens);
  } catch {
    /* preview storage may be unavailable */
  }
}

interface LensContextValue {
  lens: FolioLens;
  setLens: (next: FolioLens) => void;
}

const LensContext = createContext<LensContextValue | null>(null);

export function LensProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const search = params.toString() ? `?${params.toString()}` : "";
  const [lens, setLensState] = useState<FolioLens>(() => readFolioLens(search, storedLens()));

  useEffect(() => {
    const next = readFolioLens(search, storedLens());
    setLensState(next);
    persistLens(next);
  }, [search]);

  const setLens = useCallback(
    (next: FolioLens) => {
      persistLens(next);
      setLensState(next);
      const nextParams = new URLSearchParams(params);
      nextParams.set("lens", next);
      setParams(nextParams, { replace: true });
    },
    [params, setParams],
  );

  const value = useMemo(() => ({ lens, setLens }), [lens, setLens]);
  return <LensContext.Provider value={value}>{children}</LensContext.Provider>;
}

export function useLens(): LensContextValue {
  const ctx = useContext(LensContext);
  if (!ctx) throw new Error("useLens needs LensProvider");
  return ctx;
}

export function LensToggle() {
  const { lens, setLens } = useLens();
  return (
    <div className="lens-toggle" role="group" aria-label="Folio lens" {...tourTarget("shell.lens")}>
      <button
        type="button"
        className={lens === "principal" ? "chip chip-on" : "chip"}
        aria-pressed={lens === "principal"}
        onClick={() => setLens("principal")}
      >
        Principal
      </button>
      <button
        type="button"
        className={lens === "steward" ? "chip chip-on" : "chip"}
        aria-pressed={lens === "steward"}
        onClick={() => setLens("steward")}
      >
        Steward
      </button>
    </div>
  );
}
