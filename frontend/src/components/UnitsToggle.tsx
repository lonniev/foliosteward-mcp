import { useUnits } from "../lib/useUnits.ts";
import { UNITS_SYSTEMS, writeUnitsSystem, type UnitsSystem } from "../lib/units.ts";

const LABEL: Record<UnitsSystem, string> = { imperial: "Imperial", metric: "Metric" };

export function UnitsToggle() {
  const units = useUnits();
  return (
    <div role="radiogroup" aria-label="Units" className="units-toggle">
      {UNITS_SYSTEMS.map((system) => {
        const on = system === units;
        return (
          <button
            key={system}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={LABEL[system]}
            className={on ? "chip chip-on" : "chip"}
            onClick={() => writeUnitsSystem(system)}
          >
            {LABEL[system]}
          </button>
        );
      })}
    </div>
  );
}
