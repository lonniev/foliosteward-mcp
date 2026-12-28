import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FAMILY_OFFICES, type FamilyOffice, type OfficeId } from "./data/sample.ts";
import { humanError, listOffices } from "./lib/mcp.ts";

export const ALL_OFFICES = "all" as const;
export type OfficeScope = typeof ALL_OFFICES | string;

const OFFICE_KEY = "foliosteward:office";

interface OfficeContextValue {
  scope: OfficeScope;
  setScope: (next: OfficeScope) => void;
  matches: (officeId: OfficeId | string | undefined) => boolean;
  officeName: (officeId: OfficeId | string | undefined) => string;
  crossOffice: boolean;
  offices: FamilyOffice[];
  liveError: string | null;
}

const OfficeContext = createContext<OfficeContextValue | null>(null);

function readScope(): OfficeScope {
  try {
    const stored = localStorage.getItem(OFFICE_KEY);
    if (stored === ALL_OFFICES) return ALL_OFFICES;
    if (stored) return stored;
  } catch {
    /* preview storage may be unavailable */
  }
  return ALL_OFFICES;
}

export function OfficeProvider({ children }: { children: ReactNode }) {
  const { session } = useAppShell();
  const [scope, setScopeState] = useState<OfficeScope>(() => readScope());
  const [offices, setOffices] = useState<FamilyOffice[]>(FAMILY_OFFICES);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!session.signedIn) {
      setOffices(FAMILY_OFFICES);
      setLiveError(null);
      return;
    }
    let cancelled = false;
    listOffices("all")
      .then((page) => {
        if (cancelled) return;
        setOffices(
          page.rows.map((row) => ({
            id: row.id as OfficeId,
            name: row.name,
            short: row.short,
            principal: row.principal,
            place: row.place,
          })),
        );
        setLiveError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLiveError(humanError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session.signedIn]);

  const value = useMemo<OfficeContextValue>(() => {
    function setScope(next: OfficeScope) {
      setScopeState(next);
      localStorage.setItem(OFFICE_KEY, next);
    }
    return {
      scope,
      setScope,
      matches: (officeId) => scope === ALL_OFFICES || officeId === scope,
      officeName: (officeId) => offices.find((office) => office.id === officeId)?.short ?? "Office",
      crossOffice: scope === ALL_OFFICES,
      offices,
      liveError,
    };
  }, [scope, offices, liveError]);

  return <OfficeContext.Provider value={value}>{children}</OfficeContext.Provider>;
}

export function useOffice(): OfficeContextValue {
  const ctx = useContext(OfficeContext);
  if (!ctx) throw new Error("useOffice needs OfficeProvider");
  return ctx;
}

export function OfficeBadge({ officeId }: { officeId: OfficeId | string | undefined }) {
  const { officeName, crossOffice } = useOffice();
  if (!crossOffice) return null;
  return <span className="badge">{officeName(officeId)}</span>;
}

export function OfficeSelector() {
  const { scope, setScope, offices } = useOffice();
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
        {offices.map((office) => (
          <option key={office.id} value={office.id}>
            {office.name}
          </option>
        ))}
      </select>
    </label>
  );
}
