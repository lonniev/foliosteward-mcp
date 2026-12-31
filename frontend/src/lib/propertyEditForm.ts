export type PropertyDraft = {
  name: string;
  land_use: string;
  owner_name: string;
  address: string;
  town: string;
  county: string;
  state: string;
  parcel_id: string;
  acreage: string;
  deed_book: string;
  deed_page: string;
  assessed_land: string;
  assessed_improvements: string;
  assessed_total: string;
  assessed_year: string;
  estimated_value_usd: string;
  valuation_source: string;
  valuation_as_of: string;
  monthly_income_usd: string;
  monthly_carrying_cost_usd: string;
  boundary_description: string;
  notes: string;
  goodearth_plot_id: string;
  homedata_home_id: string;
  homedata_homes: { home_id: string; label: string }[];
  fielddata_station_id: string;
  fielddata_station_name: string;
};

export type PropertyField = Exclude<keyof PropertyDraft, "homedata_homes"> | "photo";

export type FieldErrors = Partial<Record<PropertyField, string>>;

export const FIELD_LABELS: Record<PropertyField, string> = {
  name: "Name",
  land_use: "Land use",
  owner_name: "Owner",
  address: "Address",
  town: "Town",
  county: "County",
  state: "State",
  parcel_id: "Parcel",
  acreage: "Acres",
  deed_book: "Deed book",
  deed_page: "Deed page",
  assessed_land: "Land",
  assessed_improvements: "Improvements",
  assessed_total: "Listed value",
  assessed_year: "Grand List year",
  estimated_value_usd: "Estimate",
  valuation_source: "Source",
  valuation_as_of: "As of",
  monthly_income_usd: "Income / mo",
  monthly_carrying_cost_usd: "Carrying cost / mo",
  boundary_description: "Boundary",
  notes: "Notes",
  goodearth_plot_id: "GoodEarth plot",
  homedata_home_id: "HomeData home",
  fielddata_station_id: "FieldData station",
  fielddata_station_name: "Station name",
  photo: "Upload",
};

const TEXT_LIMITS: Partial<Record<keyof PropertyDraft, number>> = {
  name: 500,
  land_use: 500,
  owner_name: 500,
  address: 500,
  town: 500,
  county: 500,
  state: 500,
  parcel_id: 500,
  deed_book: 500,
  deed_page: 500,
  valuation_source: 500,
  boundary_description: 2000,
  notes: 2000,
  goodearth_plot_id: 80,
  homedata_home_id: 80,
  fielddata_station_id: 80,
  fielddata_station_name: 500,
};

const NUMBER_FIELDS: [Exclude<keyof PropertyDraft, "homedata_homes">, string, boolean?][] = [
  ["acreage", "Acres"],
  ["assessed_land", "Land value"],
  ["assessed_improvements", "Improvements"],
  ["assessed_total", "Listed value"],
  ["assessed_year", "Grand List year", true],
  ["estimated_value_usd", "Estimate"],
  ["monthly_income_usd", "Income"],
  ["monthly_carrying_cost_usd", "Carrying cost"],
];

const SERVER_FIELD_ALIASES: Record<string, PropertyField> = {
  name: "name",
  land_use: "land_use",
  owner_name: "owner_name",
  address: "address",
  town: "town",
  county: "county",
  state: "state",
  parcel_id: "parcel_id",
  acreage: "acreage",
  deed_book: "deed_book",
  deed_page: "deed_page",
  assessed_land: "assessed_land",
  assessed_improvements: "assessed_improvements",
  assessed_total: "assessed_total",
  assessed_year: "assessed_year",
  estimated_value_usd: "estimated_value_usd",
  valuation_source: "valuation_source",
  valuation_as_of: "valuation_as_of",
  monthly_income_usd: "monthly_income_usd",
  monthly_carrying_cost_usd: "monthly_carrying_cost_usd",
  boundary_description: "boundary_description",
  notes: "notes",
  goodearth_plot_id: "goodearth_plot_id",
  homedata_home_id: "homedata_home_id",
  home_id: "homedata_home_id",
  fielddata_station_id: "fielddata_station_id",
  station_id: "fielddata_station_id",
  fielddata_station_name: "fielddata_station_name",
  station_name: "fielddata_station_name",
  display_photo_document_id: "photo",
};

export function parseNumber(value: string, label: string, whole = false): number | undefined {
  const text = value.replace(/[$,\s]/g, "").trim();
  if (!text) return undefined;
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a number, zero or more.`);
  if (whole && !Number.isInteger(number)) throw new Error(`${label} must be a whole year.`);
  return number;
}

export function validatePropertyDraft(draft: PropertyDraft): { errors: FieldErrors; numbers: Record<string, number> } {
  const errors: FieldErrors = {};
  const numbers: Record<string, number> = {};
  if (!draft.name.trim()) errors.name = "Give the property a name.";
  for (const [key, limit] of Object.entries(TEXT_LIMITS) as [Exclude<keyof PropertyDraft, "homedata_homes">, number][]) {
    const text = draft[key].trim();
    if (text.length > limit) errors[key] = `${FIELD_LABELS[key]} must be at most ${limit} characters.`;
  }
  if (draft.homedata_home_id.trim().startsWith("npub1")) {
    errors.homedata_home_id = "Link a residence with the home's home.id, not an agent npub.";
  }
  const asOf = draft.valuation_as_of.trim();
  if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    errors.valuation_as_of = "As of must be a date YYYY-MM-DD.";
  }
  for (const [key, label, whole] of NUMBER_FIELDS) {
    try {
      const value = parseNumber(String(draft[key] ?? ""), label, whole);
      if (value !== undefined) numbers[key] = value;
    } catch (err) {
      errors[key] = err instanceof Error ? err.message : `Check ${label}.`;
    }
  }
  return { errors, numbers };
}

export function failingFieldNames(errors: FieldErrors): string[] {
  return (Object.keys(errors) as PropertyField[])
    .filter((key) => errors[key])
    .map((key) => FIELD_LABELS[key] || key);
}

export function summaryForErrors(errors: FieldErrors): string {
  const names = failingFieldNames(errors);
  if (!names.length) return "";
  if (names.length === 1) return `Fix ${names[0]} before saving.`;
  return `Fix these fields before saving: ${names.join(", ")}.`;
}

export function errorsFromServerMessage(message: string): FieldErrors {
  const text = message.trim();
  if (!text) return {};
  const errors: FieldErrors = {};
  for (const [alias, field] of Object.entries(SERVER_FIELD_ALIASES)) {
    if (text === alias || text.startsWith(`${alias} `) || text.includes(` ${alias} `)) {
      errors[field] = text;
    }
  }
  if (/home\.id|HomeData home|agent npub/i.test(text)) {
    errors.homedata_home_id = text;
  }
  if (/GoodEarth plot/i.test(text)) {
    errors.goodearth_plot_id = text;
  }
  if (/display photo/i.test(text)) {
    errors.photo = text;
  }
  return errors;
}
