import type { PropertyLocation } from "../lib/mcp.ts";

export interface ParcelGeometry {
  type: "Polygon";
  coordinates: number[][][];
}

export interface ParcelCandidate {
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
  geometry: ParcelGeometry | null;
  retrieved_at: string;
  provenance: { source_name: string; source_url: string; record_id: string; retrieved_at: string }[];
}

export interface SavedParcelProperty {
  id: string;
  officeId: string;
  estate: string;
  name: string;
  address: string;
  town: string;
  county: string;
  state: string;
  parcel_id: string;
  acreage: number | null;
  land_use: string;
  assessed_total: number | null;
  assessed_year: number | null;
  deed_book: string;
  deed_page: string;
  owner_name: string;
  geometry: ParcelGeometry | null;
  provenance: ParcelCandidate["provenance"];
  field_sources: Record<string, { source_name: string; retrieved_at: string }>;
  goodearth_plot_id: string;
  location: PropertyLocation | null;
  /** List rows only: whether the full record has a location. */
  located?: boolean;
  homedata_home_id: string;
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
  image_ref?: string;
  display_photo_document_id?: string;
  fielddata_station_id?: string;
  fielddata_station_name?: string;
  tags?: string[];
}
