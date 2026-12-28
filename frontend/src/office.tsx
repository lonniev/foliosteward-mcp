import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { FAMILY_OFFICES, type OfficeId } from "./data/sample.ts";

export const ALL_OFFICES = "all" as const;
export type OfficeScope = typeof ALL_OFFICES | OfficeId;

const OFFICE_KEY = "foliosteward:office";

interface OfficeContextValue {
  scope: OfficeScope;
  setScope: (next: OfficeScope) => void;
  matches: (officeId: OfficeId | undefined) => boolean;
  officeName: (officeId: OfficeId | undefined) => string;
  crossOffice: boolean;
}

const OfficeContext = createContext<OfficeContextValue | null>(null);

function readScope(): OfficeScope {
  try {
    const stored = localStorage.getItem(OFFICE_KEY);
    if (stored === ALL_OFFICES) return ALL_OFFICES;
    if (FAMILY_OFFICES.some((office) => office.id === stored)) return stored as OfficeId;
  } catch {
    /* preview storage may be unavailable */
  }
  return ALL_OFFICES;
}

export function OfficeProvider({ children }: { children: ReactNode }) {
  const [scope, setScopeState] = useState<OfficeScope>(() => readScope());

  const value = useMemo<OfficeContextValue>(() => {
    function setScope(next: OfficeScope) {
      setScopeState(next);
      localStorage.setItem(OFFICE_KEY, next);
    }
    return {
      scope,
      setScope,
      matches: (officeId) => scope === ALL_OFFICES || officeId === scope,
      officeName: (officeId) => FAMILY_OFFICES.find((office) => office.id === officeId)?.short ?? "Office",
      crossOffice: scope === ALL_OFFICES,
    };
  }, [scope]);

  return <OfficeContext.Provider value={value}>{children}</OfficeContext.Provider>;
}

export function useOffice(): OfficeContextValue {
  const ctx = useContext(OfficeContext);
  if (!ctx) throw new Error("useOffice needs OfficeProvider");
  return ctx;
}

export function OfficeBadge({ officeId }: { officeId: OfficeId | undefined }) {
  const { officeName, crossOffice } = useOffice();
  if (!crossOffice) return null;
  return <span className="badge">{officeName(officeId)}</span>;
}

export function OfficeSelector() {
  const { scope, setScope } = useOffice();
  return (
    <label className="office-select">
      <span className="kicker">Family Office</span>
      <select
        className="field"
        aria-label="Principal / Family Office"
        value={scope}
        onChange={(e) => setScope(e.target.value as OfficeScope)}
      >
        <option value={ALL_OFFICES}>All Families (Cross-Office)</option>
        {FAMILY_OFFICES.map((office) => (
          <option key={office.id} value={office.id}>
            {office.name}
          </option>
        ))}
      </select>
    </label>
  );
}
