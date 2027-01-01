import type { CalendarSpan, OfficeCalendar } from "../lib/mcp.ts";

type Read = (officeId: string, opts?: never) => Promise<{ rows: unknown[] }>;

/** Answers the one calendar read from a test's mocked lists, as the service does from its own. */
export function calendarOfLists(lists: {
  listBookings: unknown; listTasks: unknown; listSops: unknown;
  listServiceRecords?: unknown; listAssets?: unknown; listProperties?: unknown;
}) {
  return async (officeId: string, span: CalendarSpan = {}): Promise<OfficeCalendar> => {
    const rows = async (read: unknown) => (read ? (await (read as Read)(officeId, span as never))?.rows ?? [] : []);
    const named = async (read: unknown, kind: string) =>
      (await rows(read) as { id: string; name: string }[]).map((row) => [`folio://office/${officeId}/${kind}/${row.id}`, row.name]);
    return {
      bookings: await rows(lists.listBookings),
      tasks: await rows(lists.listTasks),
      sops: await rows(lists.listSops),
      service_records: span.subject_ref ? await rows(lists.listServiceRecords) : [],
      places: Object.fromEntries([...await named(lists.listAssets, "asset"), ...await named(lists.listProperties, "property")]),
    } as OfficeCalendar;
  };
}
