import { useAppShell } from "@tollbooth-dpyc/web/react";
import {
  listAssets,
  listBudgets,
  listDispatches,
  listProperties,
  listSops,
  listStaff,
  listWorkOrders,
} from "./mcp.ts";
import { useFolioLoad } from "./useFolioLoad.ts";
import type { FolioSectionCounts } from "../components/FolioSideNav.tsx";
import { useOffice } from "../office.tsx";

const COUNT_PAGE = { limit: 1, offset: 0 };

async function totalOf(load: () => Promise<{ total: number }>): Promise<number | undefined> {
  try {
    return (await load()).total;
  } catch {
    return undefined;
  }
}

/** Totals for the Folio sidebar. Each call asks for one row and reads `total`. */
export function useFolioCounts(): FolioSectionCounts {
  const { session } = useAppShell();
  const { scope } = useOffice();
  const officeId = scope === "all" ? "all" : scope;
  const counts = useFolioLoad(session.signedIn, `counts:${officeId}`, async () => {
    const sopOffice = officeId === "all" ? "" : officeId;
    const [properties, assets, workOrders, sops, budgets, staff, assignments] = await Promise.all([
      totalOf(() => listProperties(officeId, COUNT_PAGE)),
      totalOf(() => listAssets(officeId, COUNT_PAGE)),
      totalOf(() => listWorkOrders(officeId, COUNT_PAGE)),
      sopOffice ? totalOf(() => listSops(sopOffice, COUNT_PAGE)) : Promise.resolve(undefined),
      sopOffice ? totalOf(() => listBudgets(sopOffice, COUNT_PAGE)) : Promise.resolve(undefined),
      totalOf(() => listStaff(officeId, COUNT_PAGE)),
      totalOf(() => listDispatches(officeId, COUNT_PAGE)),
    ]);
    const next: FolioSectionCounts = {};
    if (properties != null || assets != null) next.properties = (properties ?? 0) + (assets ?? 0);
    if (workOrders != null) next["work-orders"] = workOrders;
    if (sops != null) next.sops = sops;
    if (budgets != null) next.budgets = budgets;
    if (staff != null) next.purser = staff;
    if (assignments != null) next.assignments = assignments;
    return next;
  });
  return counts.data ?? {};
}
