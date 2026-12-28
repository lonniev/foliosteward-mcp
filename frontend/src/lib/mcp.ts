/**
 * FolioSteward domain tools, called through @tollbooth-dpyc/web.
 * Short names: the package prefixes `foliosteward_`.
 */

import { callTool, redact } from "@tollbooth-dpyc/web";

export interface Page<T> {
  success: boolean;
  total: number;
  limit: number;
  offset: number;
  rows: T[];
  error?: string;
}

export interface LiveOffice {
  id: string;
  name: string;
  short: string;
  principal: string;
  place: string;
}

export interface LiveAsset {
  id: string;
  office_id: string;
  category: string;
  name: string;
  image_ref?: string;
  payload?: Record<string, unknown>;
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
  question: string;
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

export interface LiveDispatch {
  id: string;
  office_id: string;
  title: string;
  estate?: string;
  staff_id: string;
  status: string;
  due?: string;
}

export interface LiveWorkOrder {
  id: string;
  office_id: string;
  asset?: string;
  task: string;
  priority?: string;
  assignee?: string;
  due?: string;
  status: string;
}

export interface WeatherReading {
  sensor_kind: string;
  quantity: number;
  unit?: string;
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

export interface LiveDevice {
  id: string;
  property_id: string;
  accessory: string;
  room?: string;
  device_type: string;
  reachable?: boolean;
  state?: Record<string, unknown>;
  last_seen?: string;
}

export interface LiveAlert {
  device_id: string;
  accessory: string;
  room?: string;
  reasons: string[];
  last_seen?: string;
}

export interface LivePlaybook {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

function refuse<T extends { success?: boolean; error?: string }>(answer: T, tool: string): T {
  if (answer.success === false) throw new Error(redact(answer.error ?? `${tool} refused`));
  return answer;
}

export function humanError(err: unknown): string {
  if (err instanceof Error && err.message) return redact(err.message);
  return "The folio service could not answer just now. Try again shortly.";
}

async function page<T>(tool: string, args: Record<string, unknown> = {}): Promise<Page<T>> {
  return refuse(await callTool<Page<T>>(tool, { limit: 20, offset: 0, ...args }), tool);
}

export async function listOffices(officeId = "all"): Promise<Page<LiveOffice>> {
  return page<LiveOffice>("list_family_offices", { office_id: officeId });
}

export async function listAssets(officeId = "all"): Promise<Page<LiveAsset>> {
  return page<LiveAsset>("list_assets", { office_id: officeId });
}

export async function listRolodex(officeId = "all"): Promise<Page<LiveRolodex>> {
  return page<LiveRolodex>("list_rolodex", { office_id: officeId });
}

export async function listDecisions(officeId = "all"): Promise<Page<LiveDecision>> {
  return page<LiveDecision>("list_decisions", { office_id: officeId });
}

export async function listStaff(officeId = "all"): Promise<Page<LiveStaff>> {
  return page<LiveStaff>("list_staff", { office_id: officeId });
}

export async function listDispatches(officeId = "all"): Promise<Page<LiveDispatch>> {
  return page<LiveDispatch>("list_dispatches", { office_id: officeId });
}

export async function listWorkOrders(officeId = "all"): Promise<Page<LiveWorkOrder>> {
  return page<LiveWorkOrder>("list_work_orders", { office_id: officeId });
}

export async function listPlaybooks(): Promise<Page<LivePlaybook>> {
  return page<LivePlaybook>("list_playbooks");
}

export async function propertyWeather(propertyId: string): Promise<WeatherResult> {
  return refuse(await callTool<WeatherResult>("property_weather", { property_id: propertyId }), "property_weather");
}

export async function listDevices(propertyId: string): Promise<Page<LiveDevice>> {
  return page<LiveDevice>("list_devices", { property_id: propertyId });
}

export async function listDeviceAlerts(propertyId: string): Promise<Page<LiveAlert>> {
  return page<LiveAlert>("list_device_alerts", { property_id: propertyId });
}
