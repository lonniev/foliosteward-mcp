import {
  DECISIONS_SEED,
  DISPATCH_SEED,
  ROLODEX_SEED,
  STAFF_SEED,
  type Decision,
  type Dispatch,
  type RolodexEntry,
  type StaffMember,
} from "./sample.ts";

const ROLODEX_KEY = "foliosteward:rolodex";
const DECISIONS_KEY = "foliosteward:decisions";
const STAFF_KEY = "foliosteward:staff";
const DISPATCH_KEY = "foliosteward:dispatch";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadRolodex(): RolodexEntry[] {
  const rows = readJson<RolodexEntry[] | null>(ROLODEX_KEY, null);
  return rows && Array.isArray(rows) ? rows : structuredClone(ROLODEX_SEED);
}

export function saveRolodex(rows: RolodexEntry[]): void {
  writeJson(ROLODEX_KEY, rows);
}

export function loadDecisions(): Decision[] {
  const rows = readJson<Decision[] | null>(DECISIONS_KEY, null);
  return rows && Array.isArray(rows) ? rows : structuredClone(DECISIONS_SEED);
}

export function saveDecisions(rows: Decision[]): void {
  writeJson(DECISIONS_KEY, rows);
}

export function loadStaff(): StaffMember[] {
  const rows = readJson<StaffMember[] | null>(STAFF_KEY, null);
  return rows && Array.isArray(rows) ? rows : structuredClone(STAFF_SEED);
}

export function saveStaff(rows: StaffMember[]): void {
  writeJson(STAFF_KEY, rows);
}

export function loadDispatches(): Dispatch[] {
  const rows = readJson<Dispatch[] | null>(DISPATCH_KEY, null);
  return rows && Array.isArray(rows) ? rows : structuredClone(DISPATCH_SEED);
}

export function saveDispatches(rows: Dispatch[]): void {
  writeJson(DISPATCH_KEY, rows);
}

export function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatStamp(iso: string | undefined): string {
  if (!iso) return "—";
  return iso.replace("T", " ").replace(/\.\d+Z$/, "Z");
}
