import { folioSubjectRef, listStakeholders } from "../lib/mcp.ts";
import { personText } from "../lib/personName.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { FolioNotice } from "./FolioNotice.tsx";
import { UpcomingBookings } from "./UpcomingBookings.tsx";

/** Who has a stake in a property, and who is coming to stay. */
export function PropertyPeople({ officeId, propertyId, name, owner }: { officeId: string; propertyId: string; name: string; owner: string }) {
  const subjectRef = folioSubjectRef(officeId, "property", propertyId);
  const load = useFolioLoad(true, `people:${subjectRef}`, () => listStakeholders(officeId, subjectRef));
  const rows = load.data?.rows ?? [];
  return (
    <div className="stack">
      <section aria-label="Stakeholders">
        <div className="kicker">Stakeholders</div>
        {load.loading ? <p className="muted" aria-busy="true">Finding the people…</p> : null}
        {load.failed ? <FolioNotice fault={load.fault} onRetry={load.retry} /> : null}
        <ul className="fact-list">
          {rows.map((person) => (
            <li key={person.id} className="meta-row">
              <span>{person.name} · {person.role.replaceAll("_", " ")}</span>
              <span className="num">{person.ownership_pct != null ? `${person.ownership_pct}%` : person.status}</span>
            </li>
          ))}
          {owner ? (
            <li className="meta-row">
              <span>{personText(owner)}</span>
              <span className="muted">Owner of record</span>
            </li>
          ) : null}
        </ul>
        {load.data && !rows.length && !owner ? <p className="muted">No one is named on this property yet.</p> : null}
      </section>
      <UpcomingBookings officeId={officeId} kind="property" id={propertyId} name={name} />
    </div>
  );
}
