import { folioRecordRef, getByRef, type LivePerson } from "./mcp.ts";

/** What only a person's own record holds. Lists leave it out. */
export interface PersonRecord {
  notes: string;
  nip05: string;
  custom_fields: { key: string; value: string }[];
}

export async function getPersonRecord(person: LivePerson): Promise<PersonRecord> {
  const blank = { notes: person.notes || "", nip05: person.nip05 || "", custom_fields: [] };
  if (!person.rolodex_id) return blank;
  const { row } = await getByRef(folioRecordRef(person.office_id, "person", person.rolodex_id));
  const held = (row ?? {}) as Partial<PersonRecord>;
  return { notes: held.notes || "", nip05: held.nip05 || "", custom_fields: held.custom_fields || [] };
}
