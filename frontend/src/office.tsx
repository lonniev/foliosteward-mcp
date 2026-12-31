import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { currentBalance, onBalanceChange } from "@tollbooth-dpyc/web";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import type { FamilyOffice, OfficeId } from "./data/folio.ts";
import { bumpFolioRefresh } from "./lib/folioRefresh.ts";
import { listOffices, type FolioFault } from "./lib/mcp.ts";
import { useFolioLoad } from "./lib/useFolioLoad.ts";
import { usePriceSignals } from "./lib/usePriceSignals.ts";

export const ALL_OFFICES = "all" as const;
export type OfficeScope = typeof ALL_OFFICES | string;

const OFFICE_KEY = "foliosteward:office";

interface OfficeContextValue {
  scope: OfficeScope;
  setScope: (next: OfficeScope) => void;
  matches: (officeId: OfficeId | string | undefined) => boolean;
  officeName: (officeId: OfficeId | string | undefined) => string;
  officeRole: (officeId: OfficeId | string | undefined) => string;
  crossOffice: boolean;
  offices: FamilyOffice[];
  officesReady: boolean;
  officesLoading: boolean;
  officesFailed: boolean;
  officesFault: FolioFault | null;
  retryOffices: () => void;
  officesAsked: boolean;
  askOffices: () => void;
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
  const prices = usePriceSignals();
  const [officesAsked, setOfficesAsked] = useState(false);
  const officesAuto = prices.mayAutoCall("list_family_offices");
  const folio = useFolioLoad(session.signedIn && prices.ready && (officesAuto || officesAsked), "offices", async () => {
    const page = await listOffices("all");
    return page.rows.map((row) => ({
      id: row.id as OfficeId,
      name: row.name,
      short: row.short,
      principal: row.principal,
      place: row.place,
      yourRoles: row.your_roles ?? [],
    }));
  });
  const offices = session.signedIn ? (folio.data ?? []) : [];

  useEffect(() => {
    let prev = currentBalance().bal?.balance_api_sats;
    return onBalanceChange(() => {
      const next = currentBalance().bal?.balance_api_sats;
      if (typeof next === "number" && typeof prev === "number" && next > prev) bumpFolioRefresh();
      if (typeof next === "number") prev = next;
    });
  }, []);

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
      officeRole: (officeId) => offices.find((office) => office.id === officeId)?.yourRoles?.[0] ?? "",
      crossOffice: scope === ALL_OFFICES,
      offices,
      officesReady: !session.signedIn || folio.data != null || (!officesAuto && !officesAsked && prices.ready),
      officesLoading: session.signedIn && (folio.loading || folio.fetching),
      officesFailed: session.signedIn && folio.failed,
      officesFault: folio.fault,
      retryOffices: folio.retry,
      officesAsked: officesAuto || officesAsked || Boolean(folio.data),
      askOffices: () => setOfficesAsked(true),
    };
  }, [scope, offices, session.signedIn, folio.data, folio.failed, folio.fault, folio.loading, folio.fetching, folio.retry, officesAuto, officesAsked, prices.ready]);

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
  const { scope, setScope, offices, officesAsked, askOffices } = useOffice();
  if (!officesAsked) {
    return (
      <button type="button" className="chip" onClick={askOffices}>
        Load offices
      </button>
    );
  }
  return (
    <label className="office-select">
      <span className="kicker">Family Office</span>
      <select
        className="field"
        aria-label="Principal / Family Office"
        value={scope}
        onChange={(e) => setScope(e.target.value as OfficeScope)}
      >
        <option value={ALL_OFFICES}>All Families</option>
        {offices.map((office) => (
          <option key={office.id} value={office.id}>
            {office.yourRoles?.[0] ? `${office.name} · ${roleLabel(office.yourRoles[0])}` : office.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function roleLabel(role: string): string {
  if (role === "principal") return "Principal";
  if (role === "steward") return "Steward";
  if (role === "staff") return "Staff";
  if (role === "advisor") return "Advisor";
  return role;
}

export function canManageMembers(role: string): boolean {
  return role === "principal" || role === "steward";
}
