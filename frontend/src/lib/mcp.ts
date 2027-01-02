/**
 * FolioSteward domain tools, called through @tollbooth-dpyc/web.
 * Short names: the package prefixes `foliosteward_`.
 */

import type { SavedParcelProperty } from "../data/parcels.ts";
import { callTool as send, isNetworkError, isTransportFailure, ProofRequiredError, redact } from "@tollbooth-dpyc/web";
import { CHECK_MS, FRESH_MS, STAMP_MS, TRUST_MS, markFolioChanged, queryClient, stampKey, stampRest, toolKey } from "./folioQuery.ts";

export interface Page<T> {
  success: boolean;
  total: number;
  limit: number;
  offset: number;
  rows: T[];
  tags_in_use?: { tag: string; count: number }[];
  match?: string;
  error?: string;
  error_code?: string;
}

export interface LiveOffice {
  id: string;
  name: string;
  short: string;
  principal: string;
  place: string;
  your_roles?: string[];
}

export interface OfficeMember {
  member_npub: string;
  role: string;
  status: string;
  invited_by?: string;
  group_id?: string;
}

export interface PendingInvite {
  group_id: string;
  role: string;
  status: string;
  invited_by?: string;
}

export interface AssetIdentifier {
  kind: string;
  value: string;
}

export interface LiveAsset {
  identifiers?: AssetIdentifier[] | null;
  id: string;
  office_id: string;
  category: string;
  tags?: string[];
  name: string;
  image_ref?: string;
  payload?: Record<string, unknown>;
  renewal?: string;
  /** The asset this one is used with, such as the tractor a mower belongs to. */
  purchased_on?: string;
  purchase_price_usd?: number | null;
  seller_name?: string;
  estimated_value_usd?: number | null;
  valuation_source?: string;
  valuation_as_of?: string;
  monthly_income_usd?: number | null;
  monthly_carrying_cost_usd?: number | null;
}

export interface LiveRolodex {
  id: string;
  office_id: string;
  category: string;
  name: string;
  role?: string;
  npub: string;
  nip05?: string;
  notes?: string;
  custom_fields?: { key: string; value: string }[];
}

export interface LiveDecision {
  id: string;
  office_id: string;
  title: string;
  matter?: string;
  /** Lists leave out the question, the options and the answer: `getDecision` has them. */
  question?: string;
  options?: string[];
  requested_by: string;
  decider_npub: string;
  decider_id?: string;
  status: string;
  urgency?: string;
  due?: string;
  delivery?: string;
  requested_at?: string;
  responded_at?: string;
  response_choice?: string;
  response_note?: string;
  signed_event_id?: string;
}

export interface LiveStaff {
  id: string;
  office_id: string;
  name: string;
  role?: string;
  npub: string;
  status: string;
  notes?: string;
  custom_fields?: { key: string; value: string }[];
}

export type TaskStatus = "open" | "assigned" | "in_progress" | "waiting" | "done";

/** Work for someone to do, on an asset or a place, by a date. */
export interface LiveTask {
  id: string;
  office_id: string;
  title: string;
  /** The asset, property, zone, or estate the work is on. Empty when `subject` is only a name. */
  subject_ref?: string;
  subject?: string;
  /** The staff member, person, or vendor who does it. Empty when `assignee` is only a name. */
  assignee_ref?: string;
  assignee?: string;
  priority?: string;
  status: TaskStatus;
  due?: string;
  completed_on?: string;
  /** The SOP this Task follows. */
  sop_id?: string;
  /** The crew whose work it is, such as Grounds Crew, whoever it is assigned to. */
  crew?: string;
  /** The labor expected, in hours. */
  estimated_hours?: number | null;
  /** What to do. Lists leave it out; `getByRef` carries it. */
  description?: string;
}

export interface WeatherReading {
  sensor_kind: string;
  quantity: number;
  unit?: string;
  /** Which probe, when a station has several of one kind, and the name its owner gave it. */
  channel?: number | null;
  channel_name?: string | null;
  observed_at?: string;
}

export interface WeatherResult {
  success: boolean;
  property_id?: string;
  station?: { station_id: string; name: string };
  readings?: WeatherReading[];
  observed_at?: string;
  source?: string;
  error?: string;
}

export interface LivePlaybook {
  id: string;
  title: string;
  summary: string;
  body?: string;
}

export class FolioError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "FolioError";
    this.code = code;
  }
}

export type FolioFault = "unreachable" | "unfunded" | "proof" | "warming" | "refused";

function refuse<T extends { success?: boolean; error?: string; error_code?: string }>(answer: T, tool: string): T {
  if (answer.success === false) {
    throw new FolioError(String(answer.error_code ?? ""), redact(answer.error ?? `${tool} refused`));
  }
  return answer;
}

/** Tools that only read. Their answers are cached by tool and arguments. */
const READS = /^(list_|get_|report_|property_)|^(budget_summary|check_office_services|fielddata_stations|residence_status|member_purser|lookup_parcel|locate_address|office_calendar)$/;
/** Writes that change no answer a page holds. */
const QUIET_WRITES = new Set(["request_vault_ticket"]);
/** Writes that change one list only. */
const NARROW_WRITES: Record<string, string> = { share_my_location: "list_people" };

/**
 * Reads whose answer comes only from the office's own records. The free `office_changes`
 * stamp says whether such an answer is still current, so it is paid for again only after a change.
 */
const STAMPED = /^(list_(assets|properties|zones|estates|rolodex|governance|decisions|tasks|vendors|valuations|stakeholders|bookings|sops|budgets|expenses|documents|service_records|policies|access)|budget_summary|get_office_services|get_family_office|get_by_ref|office_calendar)$/;

/** A refusal is handed back to the caller and never kept. */
class Refusal {
  answer: unknown;

  constructor(answer: unknown) {
    this.answer = answer;
  }
}

/** An answer, the office's stamp when it was read, and when that was. */
interface Held<T> {
  answer: T;
  stamp: string | null;
  readAt: number;
}

const refused = (answer: unknown) => (answer as { success?: boolean } | null)?.success === false;

function stampedOffice(tool: string, args: Record<string, unknown>): string {
  if (!STAMPED.test(tool)) return "";
  const named = tool === "get_by_ref" ? /^folio:\/\/office\/([^/]+)/.exec(String(args.ref ?? ""))?.[1] : args.office_id;
  return typeof named === "string" && named !== "all" ? named : "";
}

/** The office's stamp, or nothing when the service cannot say. Every read on a page shares one check. */
async function officeStamp(officeId: string): Promise<string | null> {
  if (Date.now() < stampRest.until) return null;
  try {
    const stamps = await queryClient.fetchQuery({
      queryKey: stampKey(officeId),
      staleTime: STAMP_MS,
      queryFn: async () => {
        const answer = await send<{ success?: boolean; stamps?: Record<string, string> }>("office_changes", { office_id: officeId });
        if (refused(answer) || !answer?.stamps) throw new Refusal(answer);
        return answer.stamps;
      },
    });
    // Where someone is changes often and only the people list shows it, which is not read by stamp.
    return Object.keys(stamps).filter((kind) => kind !== "person_locations").sort().map((kind) => stamps[kind]).join("");
  } catch {
    // A service without the stamp is asked again later, and answers are kept by the clock until then.
    stampRest.until = Date.now() + FRESH_MS;
    return null;
  }
}

/** A read, shared by everything that asks the same question and kept while it is current. */
async function read<T>(tool: string, args: Record<string, unknown>): Promise<T> {
  const key = toolKey(tool, args);
  const officeId = stampedOffice(tool, args);
  const state = queryClient.getQueryState<Held<T>>(key);
  const held = state?.status === "success" && !state.isInvalidated ? state.data : undefined;
  if (held) {
    const age = Date.now() - state!.dataUpdatedAt;
    if (age < CHECK_MS) return held.answer;
    if (held.stamp == null || !officeId) {
      if (Date.now() - held.readAt < FRESH_MS) return held.answer;
    } else if (Date.now() - held.readAt < TRUST_MS && (await officeStamp(officeId)) === held.stamp) {
      queryClient.setQueryData<Held<T>>(key, { ...held });
      return held.answer;
    }
  }
  const fresh = await queryClient.fetchQuery<Held<T>>({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      // The stamp is read first, so a change that lands during the read is caught at the next check.
      const stamp = officeId ? await officeStamp(officeId) : null;
      const answer = await send<T>(tool, args);
      if (refused(answer)) throw new Refusal(answer);
      return { answer, stamp, readAt: Date.now() };
    },
  });
  return fresh.answer;
}

/** Every folio call. A save marks what is held as out of date. */
async function callTool<T = unknown>(tool: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!READS.test(tool)) {
    const answer = await send<T>(tool, args);
    if (!QUIET_WRITES.has(tool) && !refused(answer)) void markFolioChanged(NARROW_WRITES[tool]);
    return answer;
  }
  try {
    return await read<T>(tool, args);
  } catch (err) {
    if (err instanceof Refusal) return err.answer as T;
    throw err;
  }
}

export const FOLIO_UNREACHABLE = "Can't reach the folio right now.";
export const FOLIO_UNFUNDED = "Not enough credits for this folio call.";
export const FOLIO_PROOF = "Sign in again from the Profile menu.";
export const FOLIO_WARMING = "The folio is warming up. Try again shortly.";
export const FOLIO_REFUSED = "The folio could not answer just now.";

const RAW_ERROR =
  /streamable http|error posting|failed to fetch|load failed|networkerror|fetch failed|econnrefused|preview: horizon|mcp error|^\s*[\{\[]/i;

const PROOF_CODES = new Set(["proof_required", "proof_invalid", "npub_invalid", "npub_missing"]);
const FUNDED_CODES = new Set(["insufficient_balance", "payment_required", "needs_funding"]);

export function classifyFolioFault(err: unknown): FolioFault {
  if (isNetworkError(err) || isTransportFailure(err)) return "unreachable";
  if (err instanceof ProofRequiredError) return "proof";
  if (!(err instanceof Error)) return "unreachable";
  const code = err instanceof FolioError ? err.code.toLowerCase() : "";
  const message = err instanceof Error ? err.message.toLowerCase() : "";
  if (FUNDED_CODES.has(code) || message.includes("insufficient balance")) return "unfunded";
  if (PROOF_CODES.has(code) || message.includes("proof is required") || message.includes("sign-in required")) return "proof";
  if (code === "vault_unavailable" || code === "warming_up") return "warming";
  if (RAW_ERROR.test(message) || message.includes("preview: horizon")) return "unreachable";
  return "refused";
}

export function folioFaultCopy(fault: FolioFault): string {
  if (fault === "unfunded") return FOLIO_UNFUNDED;
  if (fault === "proof") return FOLIO_PROOF;
  if (fault === "warming") return FOLIO_WARMING;
  if (fault === "refused") return FOLIO_REFUSED;
  return FOLIO_UNREACHABLE;
}

export function humanError(err: unknown): string {
  return folioFaultCopy(classifyFolioFault(err));
}

/** A plain sentence for a failed folio call: what failed, and what to do. */
export function folioFailureMessage(err: unknown, action: string): string {
  const fault = classifyFolioFault(err);
  if (fault === "unreachable") return `${action} The folio could not be reached. Retry in a moment.`;
  if (fault === "unfunded") return `${action} This account does not have enough credits. Buy credits, then retry.`;
  if (fault === "proof") return `${action} Sign in again from the Profile menu, then retry.`;
  if (fault === "warming") return `${action} The folio is still starting. Retry in a few seconds.`;
  if (err instanceof FolioError && err.code === "tool_not_priced") {
    return `${action} That call has no price yet. The operator needs to add it to the pricing model, then retry.`;
  }
  if (err instanceof Error && err.message && !RAW_ERROR.test(err.message)) {
    return `${action} ${err.message}`;
  }
  return `${action} The folio refused the call. Retry, and if it keeps failing tell the operator.`;
}

async function page<T>(tool: string, args: Record<string, unknown> = {}): Promise<Page<T>> {
  const full = { limit: 20, offset: 0, ...args };
  return refuse(await callTool<Page<T>>(tool, full), tool);
}

export async function listOffices(officeId = "all"): Promise<Page<LiveOffice>> {
  return page<LiveOffice>("list_family_offices", { office_id: officeId });
}

export async function listOfficeMembers(officeId: string, status: "active" | "invited" = "active", offset = 0): Promise<{
  success: boolean;
  members: OfficeMember[];
  total: number;
  limit: number;
  offset: number;
  your_roles?: string[];
}> {
  return refuse(
    await callTool("list_team_members", { team_ref: officeId, status, limit: 20, offset }),
    "list_team_members",
  );
}

export async function inviteOfficeMember(officeId: string, memberNpub: string, role: string): Promise<{
  success: boolean;
  nonce?: string;
  message?: string;
}> {
  return refuse(
    await callTool("invite_team_member", { team_ref: officeId, member_npub: memberNpub, role }),
    "invite_team_member",
  );
}

export async function acceptOfficeInvite(officeId: string, nonce: string): Promise<{ success: boolean; role?: string }> {
  return refuse(await callTool("accept_team_invite", { team_ref: officeId, nonce }), "accept_team_invite");
}

export async function declineOfficeInvite(officeId: string): Promise<{ success: boolean }> {
  return refuse(await callTool("decline_team_invite", { team_ref: officeId }), "decline_team_invite");
}

export async function removeOfficeMember(officeId: string, memberNpub: string, stepUpNonce = ""): Promise<{
  success: boolean;
  status?: string;
  nonce?: string;
  message?: string;
}> {
  const answer = await callTool<{ success: boolean; status?: string; nonce?: string; message?: string }>(
    "remove_team_member",
    { team_ref: officeId, member_npub: memberNpub, step_up_nonce: stepUpNonce },
  );
  // Both are steps on the way to a removal, not refusals, though success is false.
  if (answer.status === "step_up_required" || answer.status === "pending") return answer;
  return refuse(answer, "remove_team_member");
}

export async function listPendingOfficeInvites(offset = 0): Promise<Page<PendingInvite>> {
  const listed = await refuse(
    await callTool<{ success: boolean; invites?: PendingInvite[]; total: number; limit: number; offset: number }>(
      "list_my_team_invites",
      { limit: 20, offset },
    ),
    "list_my_team_invites",
  );
  return { ...listed, rows: listed.invites ?? [] };
}

export async function saveFamilyOffice(args: {
  name: string;
  short?: string;
  principal?: string;
  place?: string;
}): Promise<{ success: boolean; office: LiveOffice }> {
  const saved = await refuse(
    await callTool<{ success: boolean; office: LiveOffice }>("save_family_office", args),
    "save_family_office",
  );
  return saved;
}

export async function listAssets(
  officeId = "all",
  opts: { limit?: number; offset?: number; tags?: string; match?: string } = {},
): Promise<Page<LiveAsset>> {
  return page<LiveAsset>("list_assets", { office_id: officeId, ...opts });
}

export async function getAsset(assetId: string): Promise<LiveAsset> {
  return (async () => {
    const answer = refuse(
      await callTool<{ success: boolean; row: LiveAsset }>("get_asset", { asset_id: assetId }),
      "get_asset",
    );
    return answer.row;
  })();
}

export async function saveAsset(args: {
  office_id: string;
  tags?: string;
  name: string;
  property_id?: string;
  image_ref?: string;
  asset_id?: string;
  identifiers?: AssetIdentifier[];
  estimated_value_usd?: number;
  valuation_source?: string;
  valuation_as_of?: string;
  monthly_income_usd?: number;
  monthly_carrying_cost_usd?: number;
}): Promise<{ success: boolean; asset: LiveAsset }> {
  const saved = await refuse(await callTool<{ success: boolean; asset: LiveAsset }>("save_asset", { ...args }), "save_asset");
  return saved;
}

export async function listRolodex(officeId = "all"): Promise<Page<LiveRolodex>> {
  return page<LiveRolodex>("list_rolodex", { office_id: officeId });
}

/** The last place a person shared from their own device. */
export interface PersonLocation {
  lat: number;
  lon: number;
  located_at: string;
  accuracy_m?: number;
  /** Where that is, in words: "At Lake Lodge", "In Panton, Vermont". */
  place?: string;
}

export interface LivePerson {
  id: string;
  office_id: string;
  name: string;
  role: string;
  npub: string;
  nip05?: string;
  notes: string;
  email: string;
  phone: string;
  category: string;
  teams: string[];
  rolodex_id: string;
  staff_id: string;
  display_photo_document_id?: string;
  /** Only for the office's principals and stewards, and for the person. */
  location?: PersonLocation;
}

export async function listPeople(
  officeId = "all",
  team = "",
  opts: { limit?: number; offset?: number } = {},
): Promise<Page<LivePerson>> {
  const answer = await page<LivePerson>("list_people", {
    office_id: officeId,
    team,
    limit: opts.limit ?? 20,
    offset: opts.offset ?? 0,
  });
  // A list leaves out what is blank.
  const blank = { role: "", npub: "", notes: "", email: "", phone: "", category: "", teams: [], rolodex_id: "", staff_id: "" };
  return { ...answer, rows: answer.rows.map((row) => ({ ...blank, ...row })) };
}

/** Share where the caller is with one office, or with no place given, stop sharing. */
export async function shareMyLocation(officeId: string, place: { lat: number; lon: number; accuracy_m?: number; town?: string } | null): Promise<{ success: boolean }> {
  return refuse(await callTool("share_my_location", { office_id: officeId, ...(place ?? { share: false }) }), "share_my_location");
}

export async function savePerson(fields: {
  office_id: string;
  name: string;
  category?: string;
  role?: string;
  contact_npub?: string;
  notes?: string;
  nip05?: string;
  custom_fields?: string;
  entry_id?: string;
  display_photo_document_id?: string;
}): Promise<{ success: boolean; entry?: { id: string } }> {
  return refuse(await callTool("save_person", fields), "save_person");
}

export async function setPersonTeam(officeId: string, memberNpub: string, team: string, present: boolean): Promise<{ success: boolean }> {
  return refuse(
    await callTool("set_person_team", { office_id: officeId, member_npub: memberNpub, team, present }),
    "set_person_team",
  );
}

export async function listDecisions(officeId = "all", opts: { limit?: number; offset?: number } = {}): Promise<Page<LiveDecision>> {
  return page<LiveDecision>("list_decisions", { office_id: officeId, ...opts });
}

export async function getDecision(decisionId: string): Promise<LiveDecision> {
  return refuse(await callTool<{ success: boolean; row: LiveDecision }>("get_decision", { decision_id: decisionId }), "get_decision").row;
}

async function decisionCall(tool: string, args: Record<string, unknown>): Promise<LiveDecision> {
  return refuse(await callTool<{ success: boolean; decision: LiveDecision }>(tool, args), tool).decision;
}

/** Creates a decision, or with `decision_id` changes only the fields given. It is not sent until `requestDecision`. */
export async function saveDecision(args: {
  office_id: string; decision_id?: string; title?: string; question?: string; options?: string;
  decider_id?: string; matter?: string; urgency?: string; due?: string;
}): Promise<LiveDecision> {
  return decisionCall("save_decision", args);
}

/** Sends the question to the decider over Secure Courier. */
export async function requestDecision(decisionId: string): Promise<LiveDecision> {
  return decisionCall("request_decision", { decision_id: decisionId });
}

/** Records the decider's answer: the event signed here, or else a Secure Courier reply when one has come. */
export async function collectDecision(decisionId: string, signedEvent?: object): Promise<LiveDecision> {
  return decisionCall("collect_decision", { decision_id: decisionId, ...(signedEvent ? { signed_event: signedEvent } : {}) });
}

export async function withdrawDecision(decisionId: string): Promise<LiveDecision> {
  return decisionCall("withdraw_decision", { decision_id: decisionId });
}

export async function deleteDecision(decisionId: string): Promise<{ success: boolean }> {
  return refuse(await callTool<{ success: boolean }>("delete_decision", { decision_id: decisionId }), "delete_decision");
}

export async function listStaff(
  officeId = "all",
  opts: { limit?: number; offset?: number } = {},
): Promise<Page<LiveStaff>> {
  return page<LiveStaff>("list_staff", { office_id: officeId, ...opts });
}

export async function listTasks(
  officeId = "all",
  opts: { status?: string; subject_ref?: string; limit?: number; offset?: number } = {},
): Promise<Page<LiveTask>> {
  return page<LiveTask>("list_tasks", { office_id: officeId, ...opts });
}

/** Creates a Task, or with `task_id` changes only the fields given. */
export async function saveTask(args: { office_id: string; task_id?: string } & Partial<Omit<LiveTask, "id" | "office_id">>): Promise<{ success: boolean; task: LiveTask }> {
  return refuse(await callTool<{ success: boolean; task: LiveTask }>("save_task", { ...args }), "save_task");
}

export async function listVendors(
  officeId = "all",
  opts: { limit?: number; offset?: number } = {},
): Promise<Page<{ id: string; office_id: string; name: string }>> {
  return page<{ id: string; office_id: string; name: string }>("list_vendors", { office_id: officeId, ...opts });
}

/** One page of the catalog. Rows carry no steps or body: open one with getPlaybook. */
export async function listPlaybooks(offset = 0): Promise<Page<LivePlaybook>> {
  return page<LivePlaybook>("list_playbooks", { limit: 100, offset });
}

export async function getPlaybook(playbookId: string): Promise<LivePlaybook> {
  return refuse(await callTool<LivePlaybook & { success: boolean }>("get_playbook", { playbook_id: playbookId }), "get_playbook");
}

export async function propertyWeather(propertyId: string): Promise<WeatherResult> {
  return (refuse(await callTool<WeatherResult>("property_weather", { property_id: propertyId }), "property_weather"));
}

export interface LiveProperty {
  id: string;
  office_id: string;
  estate_id?: string;
  name: string;
  image_ref?: string;
  address?: string;
  town?: string;
  county?: string;
  state?: string;
  parcel_id?: string;
  acreage?: number | null;
  land_use?: string;
  assessed_total?: number | null;
  assessed_year?: number | null;
  deed_book?: string;
  deed_page?: string;
  owner_name?: string;
  geometry?: { type: string; coordinates: number[][][] } | null;
  provenance?: { source_name: string; source_url: string; record_id: string; retrieved_at: string }[];
  field_sources?: Record<string, { source_name: string; retrieved_at: string }>;
  goodearth_plot_id?: string;
  location?: PropertyLocation | null;
  /** List rows only: whether the full record has a location. */
  located?: boolean;
  homedata_home_id?: string;
  homedata_homes?: { home_id: string; label?: string }[];
  estimated_value_usd?: number | null;
  valuation_source?: string;
  valuation_as_of?: string;
  monthly_income_usd?: number | null;
  monthly_carrying_cost_usd?: number | null;
  boundary_description?: string;
  notes?: string;
  assessed_land?: number | null;
  assessed_improvements?: number | null;
  display_photo_document_id?: string;
  fielddata_station_id?: string;
  fielddata_station_name?: string;
  tags?: string[];
}

/** Where a property is: from GoodEarth, or drawn on the map. */
export interface PropertyLocation {
  lat: number;
  lon: number;
  source: string;
  matched_address?: string;
  located_at?: string;
}

/** What a save or a Locate asked of GoodEarth. A failure never undoes the save. */
export interface LocateOutcome {
  success: boolean;
  status?: string;
  message?: string;
  error?: string;
  error_code?: string;
}

export interface ParcelLookup {
  success: boolean;
  status: string;
  message: string;
  total: number;
  limit: number;
  offset: number;
  rows: Array<{
    candidate_id: string;
    source_id: string;
    source_name: string;
    source_url: string;
    record_id: string;
    parcel_id: string;
    address: string;
    town: string;
    county: string;
    state: string;
    acreage: number | null;
    land_use: string;
    assessed_land: number | null;
    assessed_improvements: number | null;
    assessed_total: number | null;
    assessed_year: number | null;
    deed_book: string;
    deed_page: string;
    owner: string;
    geometry: { type: string; coordinates: number[][][] } | null;
    retrieved_at: string;
    provenance: { source_name: string; source_url: string; record_id: string; retrieved_at: string }[];
  }>;
}

export async function listProperties(
  officeId = "all",
  opts: { limit?: number; offset?: number; tags?: string; match?: string } = {},
): Promise<Page<LiveProperty>> {
  return page<LiveProperty>("list_properties", { office_id: officeId, ...opts });
}

export async function getProperty(propertyId: string): Promise<LiveProperty> {
  return (async () => {
    const answer = refuse(
      await callTool<{ success: boolean; row: LiveProperty }>("get_property", { property_id: propertyId }),
      "get_property",
    );
    return answer.row;
  })();
}

export async function deleteProperty(propertyId: string): Promise<{ success: boolean }> {
  const gone = await refuse(await callTool<{ success: boolean }>("delete_property", { property_id: propertyId }), "delete_property");
  return gone;
}

export async function lookupParcel(description: string, officeId = "", limit = 20, offset = 0): Promise<ParcelLookup> {
  const office = officeId ? { office_id: officeId } : {};
  const args = { description, limit, offset, ...office };
  return (refuse(await callTool<ParcelLookup>("lookup_parcel", args), "lookup_parcel"));
}

/** Ask GoodEarth where this property is, from its address or its parcel id and town. */
export async function locateProperty(propertyId: string): Promise<{ success: boolean; status: string; message?: string; property: LiveProperty }> {
  return refuse(
    await callTool<{ success: boolean; status: string; message?: string; property: LiveProperty }>("locate_property", {
      property_id: propertyId,
    }),
    "locate_property",
  );
}

export async function locateAddress(address: string): Promise<{
  success: boolean;
  status: string;
  message: string;
  match: { matched_address: string; lon: number; lat: number; state: string; county: string } | null;
}> {
  return refuse(await callTool("locate_address", { address }), "locate_address");
}

export async function saveUserDrawnBoundary(args: {
  office_id: string;
  name: string;
  geometry: { type: string; coordinates: unknown };
  address?: string;
}): Promise<{ success: boolean; property: LiveProperty }> {
  return refuse(await callTool("save_user_drawn_boundary", args), "save_user_drawn_boundary");
}

export async function savePropertyFromParcel(args: {
  office_id: string;
  source_id: string;
  record_id: string;
  estate_id?: string;
  name?: string;
  property_id?: string;
}): Promise<{ success: boolean; property: LiveProperty; goodearth_offer?: { message: string } | null }> {
  return refuse(
    await callTool<{ success: boolean; property: LiveProperty; goodearth_offer?: { message: string } | null }>(
      "save_property_from_parcel",
      args,
    ),
    "save_property_from_parcel",
  );
}

export async function getByRef(ref: string): Promise<{ success: boolean; row?: LiveDocument & Record<string, unknown>; kind?: string }> {
  return refuse(await callTool("get_by_ref", { ref }), "get_by_ref");
}

export async function listGoodEarthPlots(officeId = "", limit = 20, offset = 0): Promise<Page<{ plot_id?: string; name?: string }>> {
  return refuse(
    await callTool<Page<{ plot_id?: string; name?: string }>>("list_goodearth_plots", { office_id: officeId, limit, offset }),
    "list_goodearth_plots",
  );
}

export async function linkGoodEarthPlot(officeId: string, propertyId: string, plotId: string): Promise<{ success: boolean; property?: LiveProperty }> {
  return refuse(
    await callTool("link_goodearth_plot", { office_id: officeId, property_id: propertyId, goodearth_plot_id: plotId }),
    "link_goodearth_plot",
  );
}

export async function listFieldDataStations(limit = 20, offset = 0): Promise<Page<{ station_id: string; name?: string }>> {
  return refuse(await callTool("fielddata_stations", { limit, offset }), "fielddata_stations");
}

export async function linkPropertyStation(propertyId: string, stationId: string, stationName = ""): Promise<{ success: boolean; property?: LiveProperty }> {
  return refuse(
    await callTool("link_property_station", { property_id: propertyId, station_id: stationId, station_name: stationName }),
    "link_property_station",
  );
}

export async function createGoodEarthPlot(propertyId: string): Promise<{ success: boolean; plot_id: string }> {
  return refuse(
    await callTool<{ success: boolean; plot_id: string }>("create_goodearth_plot", { property_id: propertyId }),
    "create_goodearth_plot",
  );
}

export function savedPropertyFromLive(prop: LiveProperty): SavedParcelProperty {
  return {
    id: prop.id,
    officeId: prop.office_id,
    estate: prop.estate_id || "",
    name: prop.name,
    address: prop.address || "",
    town: prop.town || "",
    county: prop.county || "",
    state: prop.state || "",
    parcel_id: prop.parcel_id || "",
    acreage: prop.acreage ?? null,
    land_use: prop.land_use || "",
    assessed_total: prop.assessed_total ?? null,
    assessed_year: prop.assessed_year ?? null,
    deed_book: prop.deed_book || "",
    deed_page: prop.deed_page || "",
    owner_name: prop.owner_name || "",
    geometry: prop.geometry?.type === "Polygon" ? (prop.geometry as SavedParcelProperty["geometry"]) : null,
    provenance: prop.provenance ?? [],
    field_sources: prop.field_sources ?? {},
    goodearth_plot_id: prop.goodearth_plot_id || "",
    location: prop.location ?? null,
    located: prop.location ? true : prop.located,
    homedata_home_id: prop.homedata_home_id || prop.homedata_homes?.[0]?.home_id || "",
    homedata_homes: prop.homedata_homes?.length
      ? prop.homedata_homes
      : prop.homedata_home_id
        ? [{ home_id: prop.homedata_home_id, label: "" }]
        : [],
    estimated_value_usd: prop.estimated_value_usd ?? null,
    valuation_source: prop.valuation_source || "",
    valuation_as_of: prop.valuation_as_of || "",
    monthly_income_usd: prop.monthly_income_usd ?? null,
    monthly_carrying_cost_usd: prop.monthly_carrying_cost_usd ?? null,
    boundary_description: prop.boundary_description || "",
    notes: prop.notes || "",
    assessed_land: prop.assessed_land ?? null,
    assessed_improvements: prop.assessed_improvements ?? null,
    image_ref: prop.image_ref || "",
    display_photo_document_id: prop.display_photo_document_id || "",
    fielddata_station_id: prop.fielddata_station_id || "",
    fielddata_station_name: prop.fielddata_station_name || "",
    tags: Array.isArray(prop.tags) ? prop.tags : ["Property"],
  };
}

export function folioSubjectRef(officeId: string, kind: "property" | "asset", id: string): string {
  return `folio://office/${officeId}/${kind}/${id}`;
}

export interface LiveStakeholder {
  id: string;
  office_id: string;
  subject_ref: string;
  name: string;
  role: string;
  ownership_pct?: number | null;
  status: string;
}

export interface LiveBooking {
  id: string;
  office_id: string;
  subject_ref: string;
  starts_on: string;
  ends_on: string;
  holder_name: string;
  holder_person_id?: string;
  booked_for_npub?: string;
  /** The zones of the property it holds. None means all of it. */
  zone_ids?: string[];
  /** The names of those zones. */
  rooms?: string[];
  /** The people who come along with the holder. */
  guests?: string[];
  /** Those who share it with the holder, by entry and by name. */
  co_holder_ids?: string[];
  co_holders?: string[];
  kind: string;
  /** What kind of stay it is, in a list. There `kind` only says that the row is a booking. */
  booking_kind?: string;
  status: string;
  timezone?: string;
  purpose?: string;
  notes?: string;
  created_by?: string;
  ref?: string;
}

export interface BookingListOpts {
  subject_ref?: string;
  asset_id?: string;
  starts_on?: string;
  ends_on?: string;
  status?: string;
  timezone?: string;
  limit?: number;
  offset?: number;
  cursor?: string;
}

export interface LiveValuation {
  id: string;
  office_id: string;
  subject_ref: string;
  value_usd: number;
  kind: string;
  source?: string;
  as_of?: string;
  low_usd?: number | null;
  high_usd?: number | null;
  comparables?: LiveComparable[] | null;
}

/** One sale or listing that a valuation rests on. */
export interface LiveComparable {
  label: string;
  price_usd: number;
  basis: "sold" | "asking";
  on?: string;
  detail?: string;
  source?: string;
  url?: string;
}

export async function listStakeholders(officeId: string, subjectRef: string): Promise<Page<LiveStakeholder>> {
  return page<LiveStakeholder>("list_stakeholders", { office_id: officeId, subject_ref: subjectRef, limit: 20, offset: 0 });
}

export async function listBookings(
  officeId: string,
  subjectRefOrOpts: string | BookingListOpts = "",
  opts: BookingListOpts = {},
): Promise<Page<LiveBooking>> {
  const extra = typeof subjectRefOrOpts === "string" ? { ...opts, subject_ref: subjectRefOrOpts } : subjectRefOrOpts;
  return page<LiveBooking>("list_bookings", {
    office_id: officeId,
    limit: extra.limit ?? 20,
    offset: extra.offset ?? 0,
    cursor: extra.cursor ?? "",
    subject_ref: extra.subject_ref ?? "",
    asset_id: extra.asset_id ?? "",
    starts_on: extra.starts_on ?? "",
    ends_on: extra.ends_on ?? "",
    status: extra.status ?? "",
    timezone: extra.timezone ?? "",
  });
}

export async function getBooking(bookingId: string): Promise<LiveBooking> {
  const answer = refuse(
    await callTool<{ success: boolean; booking?: LiveBooking; row?: LiveBooking }>("get_booking", { booking_id: bookingId }),
    "get_booking",
  );
  const row = answer.booking ?? answer.row;
  if (!row) throw new FolioError("", "get_booking refused");
  return row;
}

export async function requestBooking(args: {
  office_id: string;
  starts_on: string;
  ends_on: string;
  holder_name: string;
  subject_ref?: string;
  asset_id?: string;
  holder_person_id?: string;
  booked_for_npub?: string;
  timezone?: string;
  purpose?: string;
  notes?: string;
  kind?: string;
  zone_ids?: string[];
  guests?: string[];
  confirm?: boolean;
  override?: boolean;
}): Promise<{ success: boolean; booking: LiveBooking }> {
  return refuse(
    await callTool<{ success: boolean; booking: LiveBooking }>("request_booking", { kind: "family_stay", ...args }),
    "request_booking",
  );
}

export async function updateBooking(args: {
  booking_id: string;
  starts_on?: string;
  ends_on?: string;
  holder_name?: string;
  holder_person_id?: string;
  booked_for_npub?: string;
  timezone?: string;
  purpose?: string;
  notes?: string;
}): Promise<{ success: boolean; booking: LiveBooking }> {
  return refuse(await callTool<{ success: boolean; booking: LiveBooking }>("update_booking", args), "update_booking");
}

export async function cancelBooking(bookingId: string): Promise<{ success: boolean; booking: LiveBooking }> {
  return refuse(
    await callTool<{ success: boolean; booking: LiveBooking }>("cancel_booking", { booking_id: bookingId }),
    "cancel_booking",
  );
}

export async function confirmBooking(bookingId: string, override = false): Promise<{ success: boolean; booking: LiveBooking }> {
  return refuse(
    await callTool<{ success: boolean; booking: LiveBooking }>("confirm_booking", { booking_id: bookingId, override }),
    "confirm_booking",
  );
}

export async function listValuations(officeId: string, subjectRef: string): Promise<Page<LiveValuation>> {
  return page<LiveValuation>("list_valuations", { office_id: officeId, subject_ref: subjectRef, limit: 20, offset: 0 });
}

export interface ManualProperty {
  office_id: string;
  name: string;
  address?: string;
  town?: string;
  county?: string;
  state?: string;
  parcel_id?: string;
  owner_name?: string;
  acreage?: number;
  land_use?: string;
  assessed_total?: number;
  assessed_year?: number;
  deed_book?: string;
  deed_page?: string;
  assessed_land?: number;
  assessed_improvements?: number;
  estimated_value_usd?: number;
  valuation_source?: string;
  valuation_as_of?: string;
  monthly_income_usd?: number;
  monthly_carrying_cost_usd?: number;
  boundary_description?: string;
  notes?: string;
  image_ref?: string;
  display_photo_document_id?: string;
  property_id?: string;
  tags?: string;
}

/** Create a property by hand. A public record is optional and never required. */
export async function saveProperty(args: ManualProperty): Promise<{ success: boolean; property: LiveProperty; locate?: LocateOutcome }> {
  const saved = await refuse(
    await callTool<{ success: boolean; property: LiveProperty; locate?: LocateOutcome }>("save_property", { ...args }),
    "save_property",
  );
  return saved;
}

export interface OfficeServices {
  office_id: string;
  goodearth_service: string;
  homedata_agent: string;
  /** The property the HomeData home is; blank shows it on every property of the office. */
  homedata_property_id?: string;
  updated_at: string;
}

export async function getOfficeServices(officeId: string): Promise<{ success: boolean; services: OfficeServices }> {
  return (refuse(
    await callTool<{ success: boolean; services: OfficeServices }>("get_office_services", { office_id: officeId }),
    "get_office_services",
  ));
}

export async function saveOfficeServices(
  officeId: string,
  links: { goodearth_service?: string; homedata_agent?: string; homedata_property_id?: string },
): Promise<{ success: boolean; services: OfficeServices }> {
  const saved = await refuse(
    await callTool<{ success: boolean; services: OfficeServices }>("save_office_services", { office_id: officeId, ...links }),
    "save_office_services",
  );
  return saved;
}

export interface HomePresence {
  state: "live" | "quiet" | "silent";
  last_seen: string;
  snapshots: number;
  typical_gap_seconds: number | null;
  relays: string[];
  note: string;
}

export interface HomeSensor {
  kind: string;
  label: string;
  count: number;
  min?: number;
  max?: number;
  unit?: string;
  active?: number;
  active_label?: string;
}

export interface HomeSummary {
  home: string;
  taken_at: string;
  devices: number;
  reachable: number;
  unreachable: number;
  low_battery: number;
  sensors: HomeSensor[];
}

export interface PropertyHome {
  success: boolean;
  property_id: string;
  linked: boolean;
  home_id?: string;
  agent?: string;
  agent_npub?: string;
  presence?: HomePresence;
  summary?: HomeSummary | null;
  summary_error?: string;
  summary_message?: string;
}

/** The office's HomeData home on this property: presence, and counts when the caller may read them. */
export async function propertyHomeStatus(propertyId: string): Promise<PropertyHome> {
  return (refuse(await callTool<PropertyHome>("property_home_status", { property_id: propertyId }), "property_home_status"));
}

export interface ServiceCheck {
  linked: boolean;
  link: string;
  npub: string;
  ok: boolean;
  error?: string;
  endpoint?: string;
  version?: string;
  connected?: boolean;
  presence?: HomePresence;
  homes?: number;
  properties?: number;
  mismatch?: boolean;
  relays?: string[];
}

export interface ServicesCheck {
  success: boolean;
  office_id: string;
  goodearth: ServiceCheck;
  homedata: ServiceCheck;
}

/** Resolve each linked alias and make one free call to it. */
export async function checkOfficeServices(officeId: string): Promise<ServicesCheck> {
  return refuse(await callTool<ServicesCheck>("check_office_services", { office_id: officeId }), "check_office_services");
}

export type PeerService = "goodearth" | "homedata" | "purser" | "taskbooth";

/** GoodEarth connects through the office's linked GoodEarth; HomeData has one reader. */
function peerArgs(peer: PeerService, officeId: string): Record<string, string> {
  return peer === "goodearth" && officeId ? { office_id: officeId } : {};
}

/** Ask the peer to send the one Nostr message that lets FolioSteward act as you there. */
export async function peerConnect(peer: PeerService, officeId = ""): Promise<{ success: boolean; phrase: string; relay: string; relays?: string[] }> {
  const tool = `${peer}_connect`;
  return refuse(await callTool<{ success: boolean; phrase: string; relay: string; relays?: string[] }>(tool, peerArgs(peer, officeId)), tool);
}

export async function peerConnectFinish(peer: PeerService, phrase: string, officeId = ""): Promise<{ success: boolean; error?: string }> {
  const tool = `${peer}_connect_finish`;
  return refuse(await callTool<{ success: boolean; error?: string }>(tool, { phrase, ...peerArgs(peer, officeId) }), tool);
}

export interface ReportMissing {
  code?: string;
  text: string;
  href: string;
  link: string;
}

export interface ReportSection {
  id: string;
  title: string;
  columns: string[];
  rows: Record<string, unknown>[];
  total: number;
}

export interface ReportResult {
  success: boolean;
  report: string;
  title: string;
  principle: string;
  format: string;
  total: number;
  limit: number;
  offset: number;
  columns?: string[];
  rows: Record<string, unknown>[];
  sections?: ReportSection[];
  gaps: string[];
  missing?: ReportMissing[];
  questions: string[];
  /** What an expense register adds up to, by status. */
  totals?: Record<string, number>;
  rendered?: string;
  flag?: string;
  error?: string;
}

export interface ObligationRow {
  id: string;
  title: string;
  obligation_type: string;
  jurisdiction_level: string;
  jurisdiction_code: string;
  agency?: string;
  cadence?: string;
  rule?: string;
  roll_rule?: string;
  source_url?: string;
  source_title?: string;
  verified?: boolean;
  review?: string;
  as_of?: string;
  notes?: string;
}

export async function listObligations(
  jurisdiction = "",
  limit = 50,
  offset = 0,
  officeId = "",
): Promise<Page<ObligationRow> & { coverage?: string; research_skill?: string; principle?: string }> {
  return refuse(
    await callTool("list_obligations", { jurisdiction, office_id: officeId, limit, offset }),
    "list_obligations",
  );
}

export async function runReport(
  tool: string,
  args: Record<string, unknown>,
): Promise<ReportResult> {
  return refuse(await callTool<ReportResult>(tool, { limit: 50, offset: 0, format: "json", ...args }), tool);
}

export interface LiveTeam {
  team_id: string;
  office_id: string;
  label: string;
  name: string;
  member_count: number;
}

export interface LiveTeamMember {
  member_npub: string;
  role: string;
  status: string;
  team_id?: string;
  label?: string;
  capabilities?: string[];
  expires_at?: number;
}

export async function listTeams(officeId: string): Promise<Page<LiveTeam>> {
  const listed = await refuse(
    await callTool<{
      success: boolean;
      teams?: Array<{ team_id: string; kind?: string; name?: string; member_count?: number }>;
      total: number;
      limit: number;
      offset: number;
    }>("list_teams", { group_id: officeId, limit: 100 }),
    "list_teams",
  );
  const rows = (listed.teams ?? []).map((team) => ({
    team_id: team.team_id,
    office_id: officeId,
    label: team.kind || "",
    name: team.name || team.kind || "",
    member_count: team.member_count ?? 0,
  }));
  return { success: true, total: listed.total, limit: listed.limit, offset: listed.offset, rows };
}

export async function listTeamMembers(officeId: string, label: string, offset = 0): Promise<Page<LiveTeamMember> & { members?: LiveTeamMember[] }> {
  const listed = await refuse(
    await callTool<{
      success: boolean;
      members?: LiveTeamMember[];
      total: number;
      limit: number;
      offset: number;
    }>("list_team_members", { group_id: officeId, kind: label, limit: 20, offset }),
    "list_team_members",
  );
  const members = listed.members ?? [];
  return { success: true, total: listed.total, limit: listed.limit, offset: listed.offset, rows: members, members };
}

export interface PropertySite {
  success: boolean;
  property_id: string;
  ref: string;
  parcel: Record<string, unknown> | null;
  terrain: Record<string, unknown> | null;
  soil: Record<string, unknown> | null;
  climate: Record<string, unknown> | null;
  plot_id?: string;
  linked?: boolean;
  site_note?: string;
  errors?: Record<string, string>;
  error?: string;
  error_code?: string;
  site_code?: string;
}

export async function propertySite(propertyId: string): Promise<PropertySite> {
  return (refuse(await callTool<PropertySite>("property_site", { property_id: propertyId }), "property_site"));
}

export interface HomePick {
  home_id?: string;
  home?: string;
  agent_npub?: string;
  label?: string;
  role?: string;
  key?: string;
  publishing?: string;
}

export async function listMyHomes(limit = 20, offset = 0): Promise<Page<HomePick> & { homes?: HomePick[] }> {
  return (refuse(await callTool<Page<HomePick> & { homes?: HomePick[] }>("list_my_homes", { limit, offset }), "list_my_homes"));
}

export async function linkResidenceHome(args: {
  home_id?: string;
  property_id?: string;
  asset_id?: string;
  label?: string;
  homes?: { home_id: string; label?: string }[];
}): Promise<{ success: boolean }> {
  const saved = await refuse(await callTool<{ success: boolean }>("link_residence_home", args), "link_residence_home");
  return saved;
}

export interface HomeDevice {
  name: string;
  room: string;
  reachable: boolean;
  low_battery?: boolean;
  /** thermostat, light, fan, shade, outlet or switch. Blank for a plain sensor or a bridge. */
  type?: string;
  readings?: { kind: string; value: number; unit: string }[];
}

export interface ResidenceStatus {
  success: boolean;
  linked: boolean;
  ref?: string;
  home?: string;
  home_id?: string;
  homes?: ResidenceStatus[];
  label?: string;
  role?: string;
  access?: string;
  publishing?: string;
  publishing_label?: string;
  last_snapshot_at?: string;
  summary?: {
    devices: number;
    reachable: number;
    unreachable: number;
    battery_low: number;
    ranges?: Record<string, { min: number; max: number; unit: string; sensors: number }>;
    states?: Record<string, { active: number; sensors: number }>;
    attention?: { accessory: string; room: string; flags: string[] }[];
    rooms?: { name: string; devices: HomeDevice[] }[];
    device_rows?: HomeDevice[];
  };
  error?: string;
  error_code?: string;
  message?: string;
}

export async function residenceStatus(args: { property_id?: string; asset_id?: string }): Promise<ResidenceStatus> {
  return (refuse(await callTool<ResidenceStatus>("residence_status", args), "residence_status"));
}

export interface MemberPurser {
  success: boolean;
  member_npub: string;
  href: string;
  sponsored?: boolean;
  org_name?: string;
  label?: string;
  projects?: string[];
  moves_sats?: boolean;
  error?: string;
  error_code?: string;
}

export async function memberPurser(memberNpub: string): Promise<MemberPurser> {
  return refuse(await callTool<MemberPurser>("member_purser", { member_npub: memberNpub }), "member_purser");
}

/** Someone on a commission. One with an npub claimed it on CommissionMarket; the rest were named here. */
export interface CommissionPerson {
  ref: string;
  name: string;
  npub?: string;
}

export interface CommissionRow {
  /** Left out for one that lists itself because CommissionMarket names this folio as its source. */
  id?: string;
  office_id: string;
  task_id: string;
  title: string;
  status?: string;
  created_on?: string;
  due?: string;
  people?: CommissionPerson[];
  invited?: number;
  subject_ref?: string;
  subject?: string;
  /** Its page on CommissionMarket. */
  href: string;
  named_here?: boolean;
}

/** When CommissionMarket cannot be read, the rows are what is on file and the code says why. */
export type CommissionPage = Page<CommissionRow> & { market_error?: string; market_error_code?: string };

/** CommissionMarket's own words for how a commission stands. */
const STANDING: Record<string, string> = {
  posted: "Open", expired: "Expired", claimed: "In progress", done: "Delivered", assessed: "Graded", appealed: "Appealed",
  owed: "Award due", paid: "Paid", rejected: "Rejected", withdrawn: "Withdrawn", missed: "Missed",
};

export function commissionStanding(status = ""): string {
  return STANDING[status] ?? status;
}

export async function listCommissions(
  officeId: string,
  opts: { kind?: "property" | "asset"; record_id?: string; limit?: number; offset?: number } = {},
): Promise<CommissionPage> {
  return page<CommissionRow>("list_commissions", { office_id: officeId, ...opts });
}

/** Relates a commission by its CommissionMarket link, or with `commission_id` changes only the fields given. */
export async function saveCommission(args: {
  office_id: string;
  market_url?: string;
  commission_id?: string;
  subject_ref?: string;
  people?: string;
  title?: string;
  created_on?: string;
  due?: string;
}): Promise<{ success: boolean; commission: CommissionRow }> {
  return refuse(await callTool<{ success: boolean; commission: CommissionRow }>("save_commission", { ...args }), "save_commission");
}

export async function deleteCommission(commissionId: string): Promise<void> {
  refuse(await callTool<{ success: boolean }>("delete_commission", { commission_id: commissionId }), "delete_commission");
}

export interface LiveZone {
  id: string;
  office_id: string;
  property_id: string;
  name: string;
}

export async function listZones(
  officeId: string,
  opts: { property_id?: string; limit?: number; offset?: number } = {},
): Promise<Page<LiveZone>> {
  return page<LiveZone>("list_zones", { office_id: officeId, ...opts });
}

/** The arguments every page uses to read a whole list, so they all share one answer. */
export const WHOLE_LIST = { limit: 100, offset: 0 } as const;

/** Every row of a paged list. */
export async function everyPage<T>(read: (offset: number) => Promise<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = await read(rows.length);
    rows.push(...next.rows);
    if (!next.rows.length || rows.length >= next.total) return rows;
  }
}

export interface LiveSop {
  id: string;
  office_id: string;
  subject_ref: string;
  zone?: string;
  title: string;
  category: string;
  cadence: string;
  next_due?: string;
  last_completed_at?: string;
  /** The procedure in markdown. Lists leave it out; open the SOP by its ref. */
  body?: string;
  /** False when the SOP is only a title so far. */
  written?: boolean;
  assignee?: string;
  notes?: string;
  archived?: boolean;
  ref?: string;
  /** The last ten completions, newest first. Only an SOP opened by its ref has them. */
  recent_runs?: LiveSopRun[];
}

export interface LiveSopRun {
  id: string;
  completed_at: string;
  completed_by?: string;
  notes?: string;
  task_id?: string;
  /** True for the run saved last, the only one that can be taken back. */
  can_undo?: boolean;
}

export interface LiveBudget {
  id: string;
  office_id: string;
  subject_ref?: string;
  fiscal_year: number;
  category: string;
  name?: string;
  budgeted_usd: number;
  notes?: string;
  ref?: string;
}

export interface LiveExpense {
  id: string;
  office_id: string;
  budget_id?: string;
  subject_ref?: string;
  category: string;
  fiscal_year: number;
  vendor?: string;
  description: string;
  amount_usd: number;
  due_date?: string;
  paid_date?: string;
  status: string;
  receipt_ref?: string;
  notes?: string;
  ref?: string;
}

export interface BudgetSummaryRow {
  category: string;
  budgeted: number;
  paid: number;
  pending: number;
  planned: number;
  remaining: number;
  variance_usd: number;
  variance_pct: number | null;
}

export interface BudgetSummary {
  success: boolean;
  office_id: string;
  subject_ref?: string;
  fiscal_year: number;
  rows: BudgetSummaryRow[];
  total: BudgetSummaryRow;
  columns?: string[];
  error?: string;
  error_code?: string;
}

export async function listSops(
  officeId: string,
  filters: { subject_ref?: string; category?: string; due_before?: string; include_archived?: boolean; limit?: number; offset?: number } = {},
): Promise<Page<LiveSop>> {
  return page<LiveSop>("list_sops", { office_id: officeId, limit: 50, offset: 0, ...filters });
}

export interface LiveServiceRecord {
  id: string;
  office_id: string;
  subject_ref: string;
  title: string;
  serviced_on: string;
  vendor_name?: string;
}

export async function listServiceRecords(
  officeId: string,
  filters: { subject_ref?: string; limit?: number; offset?: number } = {},
): Promise<Page<LiveServiceRecord>> {
  return page<LiveServiceRecord>("list_service_records", { office_id: officeId, limit: 50, offset: 0, ...filters });
}

/** What a calendar shows for a span of days. `places` names the asset or property of each booking by its ref. */
export interface OfficeCalendar {
  bookings: LiveBooking[];
  tasks: LiveTask[];
  sops: LiveSop[];
  service_records: LiveServiceRecord[];
  places: Record<string, string>;
}

export interface CalendarSpan {
  starts_on?: string;
  ends_on?: string;
  subject_ref?: string;
  timezone?: string;
}

/** The same answer from the separate lists, for a service that has not priced the one read yet. */
async function calendarFromLists(officeId: string, span: CalendarSpan): Promise<OfficeCalendar> {
  const subject = span.subject_ref ? { subject_ref: span.subject_ref } : {};
  const [bookings, tasks, sops, service_records, assets, properties] = await Promise.all([
    everyPage((offset) => listBookings(officeId, { ...span, limit: 100, offset })),
    everyPage((offset) => listTasks(officeId, { ...subject, limit: 100, offset })),
    everyPage((offset) => listSops(officeId, { ...subject, limit: 100, offset })),
    span.subject_ref
      ? everyPage((offset) => listServiceRecords(officeId, { ...subject, limit: 100, offset })).catch(() => [])
      : [],
    span.subject_ref ? [] : everyPage((offset) => listAssets(officeId, { limit: 100, offset })).catch(() => []),
    span.subject_ref ? [] : everyPage((offset) => listProperties(officeId, { limit: 100, offset })).catch(() => []),
  ]);
  const places = Object.fromEntries([
    ...assets.map((row) => [folioSubjectRef(officeId, "asset", row.id), row.name]),
    ...properties.map((row) => [folioSubjectRef(officeId, "property", row.id), row.name]),
  ]);
  return { bookings, tasks, sops, service_records, places };
}

/** One read for a calendar: the bookings that touch the span, the dated work, and for one subject its finished care. */
export async function officeCalendar(officeId: string, span: CalendarSpan = {}): Promise<OfficeCalendar> {
  try {
    return refuse(
      await callTool<OfficeCalendar & { success?: boolean }>("office_calendar", { office_id: officeId, ...span }),
      "office_calendar",
    );
  } catch (err) {
    const unready = (err instanceof FolioError && err.code === "tool_not_priced")
      || (err instanceof Error && /unknown tool/i.test(err.message));
    if (!unready) throw err;
    return calendarFromLists(officeId, span);
  }
}

export interface LivePolicy {
  id: string;
  office_id: string;
  policy_number: string;
  coverage: string;
  carrier: string;
  effective_on: string;
  expires_on: string;
  premium_usd?: number | null;
  covers?: { subject_ref: string; label?: string; limit_usd?: number | null }[];
  vendor_name?: string;
  /** The declarations page in the Vault. */
  document_id?: string;
}

export async function listPolicies(
  officeId: string,
  filters: { subject_ref?: string; include_expired?: boolean; limit?: number; offset?: number } = {},
): Promise<Page<LivePolicy>> {
  return page<LivePolicy>("list_policies", { office_id: officeId, limit: 50, offset: 0, ...filters });
}

export async function saveSop(args: Record<string, unknown>): Promise<{ success: boolean; sop: LiveSop }> {
  const saved = await refuse(await callTool<{ success: boolean; sop: LiveSop }>("save_sop", args), "save_sop");
  return saved;
}

export async function deleteSop(sopId: string, archive = true): Promise<{ success: boolean; sop_id: string }> {
  const gone = await refuse(await callTool<{ success: boolean; sop_id: string }>("delete_sop", { sop_id: sopId, archive }), "delete_sop");
  return gone;
}

export async function completeSop(args: {
  sop_id: string;
  notes?: string;
  /** The day it was done, in the patron's time zone. */
  completed_at?: string;
  next_due?: string;
}): Promise<{ success: boolean; sop: LiveSop; run?: LiveSopRun }> {
  const saved = await refuse(await callTool<{ success: boolean; sop: LiveSop; run?: LiveSopRun }>("complete_sop", args), "complete_sop");
  return saved;
}

export async function undoSopRun(sopId: string, runId: string): Promise<{ success: boolean; sop: LiveSop; next_due_restored: boolean }> {
  return refuse(
    await callTool<{ success: boolean; sop: LiveSop; next_due_restored: boolean }>("complete_sop", { sop_id: sopId, undo_run_id: runId }),
    "complete_sop",
  );
}

export async function listBudgets(
  officeId: string,
  filters: { subject_ref?: string; fiscal_year?: number; category?: string; limit?: number; offset?: number } = {},
): Promise<Page<LiveBudget>> {
  return page<LiveBudget>("list_budgets", { office_id: officeId, limit: 50, offset: 0, ...filters });
}

export async function saveBudget(args: Record<string, unknown>): Promise<{ success: boolean; budget: LiveBudget }> {
  const saved = await refuse(await callTool<{ success: boolean; budget: LiveBudget }>("save_budget", args), "save_budget");
  return saved;
}

export async function deleteBudget(budgetId: string): Promise<{ success: boolean; budget_id: string }> {
  const gone = await refuse(await callTool<{ success: boolean; budget_id: string }>("delete_budget", { budget_id: budgetId }), "delete_budget");
  return gone;
}

export async function listExpenses(
  officeId: string,
  filters: { subject_ref?: string; budget_id?: string; fiscal_year?: number; category?: string; status?: string } = {},
): Promise<Page<LiveExpense>> {
  return page<LiveExpense>("list_expenses", { office_id: officeId, limit: 50, offset: 0, ...filters });
}

export async function saveExpense(args: Record<string, unknown>): Promise<{ success: boolean; expense: LiveExpense }> {
  const saved = await refuse(await callTool<{ success: boolean; expense: LiveExpense }>("save_expense", args), "save_expense");
  return saved;
}

export async function deleteExpense(expenseId: string): Promise<{ success: boolean; expense_id: string }> {
  const gone = await refuse(await callTool<{ success: boolean; expense_id: string }>("delete_expense", { expense_id: expenseId }), "delete_expense");
  return gone;
}

export async function budgetSummary(
  officeId: string,
  filters: { subject_ref?: string; fiscal_year?: number } = {},
): Promise<BudgetSummary> {
  const args = { office_id: officeId, ...filters };
  return (refuse(
    await callTool<BudgetSummary>("budget_summary", args),
    "budget_summary",
  ));
}

export interface DocumentSignature {
  id?: string;
  pubkey?: string;
  created_at?: number;
  kind?: number;
  tags?: string[][];
  content?: string;
  sig?: string;
  signer_npub: string;
  signed_at?: string | number;
  verified_at?: string;
  sha256?: string;
  matches_current_sha256?: boolean;
  valid?: boolean;
  stale?: boolean;
}

export interface DocumentSignatureStatus {
  verified_count: number;
  unsigned: boolean;
  mismatched: boolean;
}

/** A property or asset that points at a Vault file, and through what. */
export interface DocumentCitation {
  ref: string;
  kind: "property" | "asset";
  id: string;
  name: string;
  via: string[];
}

export interface LiveDocument {
  id: string;
  office_id: string;
  subject_ref?: string;
  folder_path: string;
  filename: string;
  title: string;
  category: string;
  mime_type?: string;
  size_bytes?: number | null;
  sha256?: string;
  r2_key?: string;
  file_url?: string;
  expires_at?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
  visibility?: "office" | "selected" | string;
  allowed_npubs?: string[];
  signatures?: DocumentSignature[];
  signature_status?: DocumentSignatureStatus;
  verified_count?: number;
  cited_by?: DocumentCitation[];
  ref?: string;
}

export interface DocumentPage extends Page<LiveDocument> {
  vault_ready?: boolean;
  folders?: string[];
  cursor?: string;
}

export interface VaultTicket {
  success: boolean;
  method: string;
  office_id: string;
  doc_id: string;
  patron_npub?: string;
  r2_key: string;
  exp: number;
  ticket: string;
  url: string;
  operator_npub?: string;
  vault_ready?: boolean;
  error?: string;
  error_code?: string;
}

export async function listDocuments(
  officeId: string,
  filters: {
    subject_ref?: string;
    folder_path?: string;
    category?: string;
    expiring_within_days?: number;
    q?: string;
    name?: string;
    date_from?: string;
    date_to?: string;
    content?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<DocumentPage> {
  return page<LiveDocument>("list_documents", { office_id: officeId, limit: 20, offset: 0, ...filters }) as Promise<DocumentPage>;
}

export async function saveDocument(args: Record<string, unknown>): Promise<{ success: boolean; document: LiveDocument; vault_ready?: boolean }> {
  const saved = await refuse(
    await callTool<{ success: boolean; document: LiveDocument; vault_ready?: boolean }>("save_document", args),
    "save_document",
  );
  return saved;
}

export async function requestVaultTicket(args: {
  office_id: string;
  doc_id: string;
  method: "PUT" | "GET" | "DELETE";
  r2_key?: string;
}): Promise<VaultTicket> {
  return refuse(await callTool<VaultTicket>("request_vault_ticket", args), "request_vault_ticket");
}

export async function deleteDocument(docId: string): Promise<{
  success: boolean;
  doc_id: string;
  ticket?: VaultTicket;
  vault_ready?: boolean;
}> {
  const gone = await refuse(
    await callTool<{ success: boolean; doc_id: string; ticket?: VaultTicket; vault_ready?: boolean }>("delete_document", {
      doc_id: docId,
    }),
    "delete_document",
  );
  return gone;
}

export function folioRecordRef(
  officeId: string,
  kind: "property" | "zone" | "asset" | "person" | "vendor" | "staff" | "task" | "budget" | "expense" | "document" | "sop",
  id: string,
): string {
  return `folio://office/${officeId}/${kind}/${id}`;
}
