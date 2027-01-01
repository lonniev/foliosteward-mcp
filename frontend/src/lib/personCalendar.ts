/** The office calendar, narrowed to the events one person is part of. */

import { bookingEvents, type AssetEvent } from "./assetCalendar.ts";
import { folioRecordRef, folioSubjectRef, type LiveBooking, type LivePerson, type LiveSop, type LiveTask } from "./mcp.ts";
import { personText } from "./personName.ts";

function sameName(left: string | undefined, right: string): boolean {
  const key = (text: string | undefined) => personText(text).toLocaleLowerCase();
  return key(right) !== "" && key(left) === key(right);
}

/** A record that names the person by id or npub settles it. Only one that names neither is matched by name. */
function isHolder(row: LiveBooking, person: LivePerson): boolean {
  if (row.holder_person_id || row.booked_for_npub) {
    return Boolean(
      (row.holder_person_id && row.holder_person_id === person.rolodex_id)
      || (row.booked_for_npub && row.booked_for_npub === person.npub),
    );
  }
  return sameName(row.holder_name, person.name);
}

/** The person's stays, each called by where they will be. `places` names each asset and property by its ref. */
export function personStays(rows: LiveBooking[], person: LivePerson, places: Record<string, string>): AssetEvent[] {
  const mine = rows.filter((row) => row.office_id === person.office_id && isHolder(row, person));
  const where = new Map(mine.map((row) => [`booking-${row.id}`, places[row.subject_ref] || ""]));
  return bookingEvents(mine).map((event) => {
    const place = where.get(event.id);
    return place ? { ...event, title: place } : { ...event, title: event.kind };
  });
}

/** Tasks the person has still to do, and routines in their name. */
export function personWork(tasks: LiveTask[], sops: LiveSop[], person: LivePerson): AssetEvent[] {
  const refs = [
    person.rolodex_id && folioRecordRef(person.office_id, "person", person.rolodex_id),
    person.staff_id && folioRecordRef(person.office_id, "staff", person.staff_id),
  ].filter(Boolean);
  const day = (text: string | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(text || "") ? text!.slice(0, 10) : "");
  const work = (id: string, due: string, title: string, kind: string): AssetEvent =>
    ({ id, start: due, end: due, care: true, word: kind.toLowerCase(), pending: false, title, kind, note: "" });
  return [
    ...tasks
      .filter((row) => row.office_id === person.office_id && row.status !== "done" && day(row.due)
        && (row.assignee_ref ? refs.includes(row.assignee_ref) : sameName(row.assignee, person.name)))
      .map((row) => work(`task-${row.id}`, day(row.due), row.title, "Task")),
    ...sops
      .filter((row) => row.office_id === person.office_id && !row.archived && day(row.next_due) && sameName(row.assignee, person.name))
      .map((row) => work(`sop-${row.id}`, day(row.next_due), row.title, "Routine")),
  ];
}

/** Names by ref, from the office's assets and properties. */
export function placeNames(
  officeId: string, assets: { id: string; name: string }[], properties: { id: string; name: string }[],
): Record<string, string> {
  return Object.fromEntries([
    ...assets.map((row) => [folioSubjectRef(officeId, "asset", row.id), row.name]),
    ...properties.map((row) => [folioSubjectRef(officeId, "property", row.id), row.name]),
  ]);
}
