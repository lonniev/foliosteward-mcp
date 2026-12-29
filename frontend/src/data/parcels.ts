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
}

export const SAMPLE_ADDISON: ParcelCandidate = {
  candidate_id: "vt-vcgi:124038",
  source_id: "vt-vcgi",
  source_name: "Vermont VCGI statewide parcels",
  source_url: "https://geodata.vermont.gov/pages/parcels",
  record_id: "124038",
  parcel_id: "387-120-11531",
  address: "4029 CASE STREET",
  town: "MIDDLEBURY",
  county: "Addison County",
  state: "VT",
  acreage: 2,
  land_use: "R1",
  assessed_land: 85000,
  assessed_improvements: 149200,
  assessed_total: 234200,
  assessed_year: 2025,
  deed_book: "318",
  deed_page: "456",
  owner: "WATSON JOSHUA L",
  geometry: {
    type: "Polygon",
    coordinates: [[
      [-73.0975960796587, 44.0287323731492],
      [-73.0983434923481, 44.028018331339],
      [-73.0987769932531, 44.0282705245064],
      [-73.0976970907208, 44.0292368111095],
      [-73.0969929543702, 44.0293078819072],
      [-73.0975960796587, 44.0287323731492],
    ]],
  },
  retrieved_at: "2026-12-29T00:00:00Z",
  provenance: [
    {
      source_name: "Vermont VCGI statewide parcels",
      source_url: "https://geodata.vermont.gov/pages/parcels",
      record_id: "124038",
      retrieved_at: "2026-12-29T00:00:00Z",
    },
    {
      source_name: "Vermont VCGI statewide parcels join",
      source_url: "https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_PTTR_point_WM_v1_view/FeatureServer/0",
      record_id: "240848",
      retrieved_at: "2026-12-29T00:00:00Z",
    },
  ],
};

export function sampleLookup(description: string): { status: string; message: string; rows: ParcelCandidate[] } {
  const text = description.trim().toLowerCase();
  if (!text) return { status: "need_place", message: "Describe the property.", rows: [] };
  if (text.includes("rhode island") || text.endsWith(", ri") || text.includes(", ri ")) {
    return {
      status: "no_source",
      message: "Rhode Island publishes tax parcels town by town. There is no free statewide assessor layer with owner and values.",
      rows: [],
    };
  }
  if (text.includes("middlebury") || text.includes("387-120-11531") || text.includes("4029 case") || text.includes("addison")) {
    return { status: "ok", message: "One public parcel matches.", rows: [SAMPLE_ADDISON] };
  }
  return {
    status: "not_found",
    message: "No public parcel matched that description. Try the SPAN or parcel id, a street address, or owner plus town.",
    rows: [],
  };
}
