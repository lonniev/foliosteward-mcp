import { useEffect, useState } from "react";
import { UNITS_EVENT, readUnitsSystem, type UnitsSystem } from "./units.ts";

export function useUnits(): UnitsSystem {
  const [units, setUnits] = useState<UnitsSystem>(() => readUnitsSystem());
  useEffect(() => {
    const sync = () => setUnits(readUnitsSystem());
    window.addEventListener(UNITS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(UNITS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return units;
}
