import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/PageHeader.tsx";
import Principal from "./Principal.tsx";
import Steward from "./Steward.tsx";

export type FolioLens = "principal" | "steward";

const LENS_KEY = "foliosteward:lens";

export function readFolioLens(search: string, stored: string | null): FolioLens {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("lens");
  if (query === "steward" || query === "principal") return query;
  if (stored === "steward" || stored === "principal") return stored;
  return "principal";
}

function LensToggle({ lens, onChange }: { lens: FolioLens; onChange: (next: FolioLens) => void }) {
  return (
    <div className="lens-toggle" role="group" aria-label="Folio lens">
      <button type="button" className={lens === "principal" ? "chip chip-on" : "chip"} aria-pressed={lens === "principal"} onClick={() => onChange("principal")}>
        Principal
      </button>
      <button type="button" className={lens === "steward" ? "chip chip-on" : "chip"} aria-pressed={lens === "steward"} onClick={() => onChange("steward")}>
        Steward
      </button>
    </div>
  );
}

export default function Folio() {
  const [params, setParams] = useSearchParams();
  const lens = useMemo(
    () => readFolioLens(params.toString() ? `?${params.toString()}` : "", typeof localStorage === "undefined" ? null : localStorage.getItem(LENS_KEY)),
    [params],
  );

  useEffect(() => {
    localStorage.setItem(LENS_KEY, lens);
  }, [lens]);

  function setLens(next: FolioLens) {
    localStorage.setItem(LENS_KEY, next);
    const nextParams = new URLSearchParams(params);
    if (next === "principal") nextParams.delete("lens");
    else nextParams.set("lens", next);
    setParams(nextParams, { replace: true });
  }

  return (
    <div className="page stack">
      <PageHeader title="Folio" action={<LensToggle lens={lens} onChange={setLens} />} />
      {lens === "steward" ? <Steward hideHeader /> : <Principal hideHeader />}
    </div>
  );
}
