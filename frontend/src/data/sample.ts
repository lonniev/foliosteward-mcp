export type AssetId = "houses" | "yachts" | "planes" | "autos" | "golf" | "falconry";

export interface Asset {
  id: AssetId;
  category: string;
  name: string;
  photo: string;
  readiness: string;
  readinessTone: "ok" | "warn";
  valuationGbp: number;
  ytdCareGbp: number;
  ytdBudgetGbp: number;
  nextRenewal: string;
  stewardNote: string;
  decisionMakerId: string;
  milestones: { label: string; when: string; state: string }[];
  consents: { title: string; amountGbp: number; rail: string; status: string }[];
}

export interface QueueItem {
  id: string;
  asset: string;
  task: string;
  priority: "High" | "Medium" | "Low";
  assignee: string;
  due: string;
  status: "Open" | "Booked" | "Waiting";
}

export interface Renewal {
  id: string;
  cover: string;
  asset: string;
  renews: string;
  days: number;
  amountGbp: number;
}

export interface Specialist {
  id: string;
  name: string;
  craft: string;
  milestone: string;
  escrowGbp: number;
  status: string;
}

export interface PayrollRow {
  id: string;
  role: string;
  cadence: string;
  lastSettled: string;
  amountSats: number;
}

export type AdvisorCategory = "Accountants" | "Legal" | "Banks";

export interface Advisor {
  id: string;
  category: AdvisorCategory;
  role: string;
  firm: string;
  jurisdiction: string;
  handle: string;
  retainer: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  seat: string;
  poa: string;
  poaStatus: string;
  authority: string;
}

export interface Playbook {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

export const SAMPLE_NPUB = "npub1foliosteardsample000000000000000000000000000000000";

export const ASSETS: Asset[] = [
  {
    id: "houses",
    category: "Houses & Estates",
    name: "Bibury Stone Manor",
    photo: "/images/houses.jpg",
    readiness: "Ready",
    readinessTone: "ok",
    valuationGbp: 8_400_000,
    ytdCareGbp: 186_400,
    ytdBudgetGbp: 210_000,
    nextRenewal: "2027-03-18",
    stewardNote: "South elevation pointing holds. Slate roof escrow awaits principal consent.",
    decisionMakerId: "principal",
    milestones: [
      { label: "Spring walkthrough", when: "2026-04-12", state: "Done" },
      { label: "Chimney survey", when: "2026-09-03", state: "Done" },
      { label: "Slate roof restore", when: "2027-02-01", state: "Consent" },
    ],
    consents: [
      {
        title: "Cotswold slate roof restoration escrow",
        amountGbp: 14_500,
        rail: "Watch / Nostr",
        status: "Awaiting principal",
      },
    ],
  },
  {
    id: "yachts",
    category: "Yachts",
    name: "SY Halcyon",
    photo: "/images/yachts.jpg",
    readiness: "Yard hold",
    readinessTone: "warn",
    valuationGbp: 3_150_000,
    ytdCareGbp: 94_200,
    ytdBudgetGbp: 88_000,
    nextRenewal: "2027-01-22",
    stewardNote: "Winter berth confirmed. Refit deposit needs maritime counsel on the matrix.",
    decisionMakerId: "principal",
    milestones: [
      { label: "Haul-out", when: "2026-11-08", state: "Done" },
      { label: "Rig inspection", when: "2026-12-14", state: "Booked" },
      { label: "Refit deposit", when: "2027-01-10", state: "Consent" },
    ],
    consents: [
      {
        title: "Yacht refit deposit",
        amountGbp: 38_000,
        rail: "Watch / Nostr",
        status: "Awaiting principal",
      },
    ],
  },
  {
    id: "planes",
    category: "Planes",
    name: "G-COTW Light Jet",
    photo: "/images/planes.jpg",
    readiness: "Airworthy",
    readinessTone: "ok",
    valuationGbp: 6_750_000,
    ytdCareGbp: 142_800,
    ytdBudgetGbp: 150_000,
    nextRenewal: "2027-02-09",
    stewardNote: "Kemble hangar paid through March. CAMO pack is current.",
    decisionMakerId: "principal",
    milestones: [
      { label: "Annual inspection", when: "2026-08-19", state: "Done" },
      { label: "Hangar renewal", when: "2027-02-09", state: "Open" },
    ],
    consents: [],
  },
  {
    id: "autos",
    category: "Autos",
    name: "Coach House Collection",
    photo: "/images/autos.jpg",
    readiness: "Ready",
    readinessTone: "ok",
    valuationGbp: 1_280_000,
    ytdCareGbp: 27_600,
    ytdBudgetGbp: 32_000,
    nextRenewal: "2027-04-02",
    stewardNote: "E-Type battery tender on. MOT window opens in March.",
    decisionMakerId: "spouse",
    milestones: [
      { label: "Coach house climate check", when: "2026-10-01", state: "Done" },
      { label: "MOT", when: "2027-03-20", state: "Open" },
    ],
    consents: [],
  },
  {
    id: "golf",
    category: "Golf Courses",
    name: "Windrush Park Links",
    photo: "/images/golf.jpg",
    readiness: "In season",
    readinessTone: "ok",
    valuationGbp: 12_200_000,
    ytdCareGbp: 410_000,
    ytdBudgetGbp: 425_000,
    nextRenewal: "2027-05-01",
    stewardNote: "Greens recovery after autumn aeration is on plan.",
    decisionMakerId: "spouse",
    milestones: [
      { label: "Aeration", when: "2026-10-22", state: "Done" },
      { label: "Irrigation audit", when: "2027-03-04", state: "Open" },
    ],
    consents: [],
  },
  {
    id: "falconry",
    category: "Falconries",
    name: "Ridge Mews Falconry",
    photo: "/images/falconry.jpg",
    readiness: "Mews quiet",
    readinessTone: "ok",
    valuationGbp: 640_000,
    ytdCareGbp: 48_900,
    ytdBudgetGbp: 52_000,
    nextRenewal: "2027-01-15",
    stewardNote: "Peregrine moult complete. Mews licence renews in January.",
    decisionMakerId: "seneschal",
    milestones: [
      { label: "Moult check", when: "2026-11-30", state: "Done" },
      { label: "Licence renewal", when: "2027-01-15", state: "Open" },
    ],
    consents: [],
  },
];

export const QUEUE: QueueItem[] = [
  { id: "q1", asset: "Bibury Stone Manor", task: "Slate ridge inspection", priority: "High", assignee: "Mason Holt", due: "2027-01-08", status: "Open" },
  { id: "q2", asset: "SY Halcyon", task: "Standing rig survey", priority: "High", assignee: "Yard master", due: "2027-01-14", status: "Booked" },
  { id: "q3", asset: "G-COTW Light Jet", task: "Hangar humidity log", priority: "Medium", assignee: "CAMO clerk", due: "2027-01-04", status: "Open" },
  { id: "q4", asset: "Coach House Collection", task: "E-Type battery tender", priority: "Low", assignee: "Coachman", due: "2027-01-20", status: "Open" },
  { id: "q5", asset: "Windrush Park Links", task: "Winter greens walk", priority: "Medium", assignee: "Head greenkeeper", due: "2027-01-11", status: "Open" },
  { id: "q6", asset: "Ridge Mews Falconry", task: "Mews licence pack", priority: "High", assignee: "Austringer", due: "2027-01-06", status: "Waiting" },
  { id: "q7", asset: "Bibury Stone Manor", task: "Boiler service", priority: "Medium", assignee: "Estate engineer", due: "2027-02-02", status: "Booked" },
];

export const RENEWALS: Renewal[] = [
  { id: "r1", cover: "Estate buildings", asset: "Bibury Stone Manor", renews: "2027-03-18", days: 80, amountGbp: 42_800 },
  { id: "r2", cover: "Hull & machinery", asset: "SY Halcyon", renews: "2027-01-22", days: 25, amountGbp: 61_400 },
  { id: "r3", cover: "Hangar & hull", asset: "G-COTW Light Jet", renews: "2027-02-09", days: 43, amountGbp: 88_200 },
  { id: "r4", cover: "Classic motor", asset: "Coach House Collection", renews: "2027-04-02", days: 95, amountGbp: 9_650 },
  { id: "r5", cover: "Course liability", asset: "Windrush Park Links", renews: "2027-05-01", days: 124, amountGbp: 37_000 },
  { id: "r6", cover: "Mews licence", asset: "Ridge Mews Falconry", renews: "2027-01-15", days: 18, amountGbp: 1_240 },
];

export const SPECIALISTS: Specialist[] = [
  { id: "s1", name: "Holt & Sons", craft: "Cotswold stonemason", milestone: "Roof escrow stage 1", escrowGbp: 14_500, status: "Invite only" },
  { id: "s2", name: "Alder Rigging", craft: "Yacht rigger", milestone: "Refit deposit", escrowGbp: 38_000, status: "Held" },
  { id: "s3", name: "Kemble CAMO", craft: "Aviation continuing airworthiness", milestone: "Annual pack", escrowGbp: 6_800, status: "Settled" },
];

export const PAYROLL: PayrollRow[] = [
  { id: "p1", role: "Head housekeeper", cadence: "Monthly retainer", lastSettled: "2026-12-01", amountSats: 420_000 },
  { id: "p2", role: "Head gardener", cadence: "Monthly retainer", lastSettled: "2026-12-01", amountSats: 380_000 },
  { id: "p3", role: "Austringer", cadence: "Monthly retainer", lastSettled: "2026-12-01", amountSats: 260_000 },
  { id: "p4", role: "Night watch", cadence: "Weekly payroll", lastSettled: "2026-12-22", amountSats: 48_000 },
];

export const ADVISORS: Advisor[] = [
  { id: "a1", category: "Accountants", role: "Family-office CPA", firm: "Windrush Tax", jurisdiction: "England & Wales", handle: "npub1acctsample…c0tw", retainer: "Year-end pack" },
  { id: "a2", category: "Accountants", role: "Trust tax", firm: "Bibury Fiduciary", jurisdiction: "England & Wales", handle: "npub1taxsample…man0r", retainer: "Quarterly" },
  { id: "a3", category: "Legal", role: "Trust & estate", firm: "Inn Chambers", jurisdiction: "England & Wales", handle: "npub1legalsample…tr5t", retainer: "On call" },
  { id: "a4", category: "Legal", role: "Maritime counsel", firm: "Harbour Note", jurisdiction: "UK / Malta flag", handle: "npub1seasample…h4lc", retainer: "Refit watch" },
  { id: "a5", category: "Legal", role: "Aviation counsel", firm: "Kemble Brief", jurisdiction: "UK CAA", handle: "npub1airsample…c0tw", retainer: "CAMO review" },
  { id: "a6", category: "Banks", role: "Private banking", firm: "Cotswold Private", jurisdiction: "London", handle: "npub1banksample…pr1v", retainer: "Custody" },
  { id: "a7", category: "Banks", role: "Title & escrow", firm: "Manor Title", jurisdiction: "HM Land Registry", handle: "npub1titlesample…escw", retainer: "Deal desk" },
];

export const FAMILY: FamilyMember[] = [
  { id: "principal", name: "Principal", seat: "Asset owner", poa: "General · Property · Financial", poaStatus: "Current", authority: "All classes · spend above £25,000 · Aviation & Yacht" },
  { id: "spouse", name: "Spouse / Master Gardener", seat: "Manor grounds", poa: "Property", poaStatus: "Current", authority: "Manor Grounds & Cottage up to £15,000" },
  { id: "seneschal", name: "Seneschal", seat: "Steward", poa: "Financial (limited)", poaStatus: "Current", authority: "Routine care below £2,500" },
  { id: "heir", name: "Heir", seat: "Family", poa: "Healthcare", poaStatus: "Lodged", authority: "No asset spend authority" },
];

export const PLAYBOOKS: Playbook[] = [
  {
    id: "onboard",
    title: "Onboard a New Estate",
    summary: "Capture the folio, seats, and first care calendar.",
    steps: ["Name the principal and seneschal", "Register each asset class", "Load insurance and warranties", "Set spend thresholds"],
  },
  {
    id: "renewal",
    title: "90-Day Renewal & Warranty Audit",
    summary: "Surface every cover that expires inside ninety days.",
    steps: ["List renewals by days remaining", "Match each cover to an asset", "Flag amounts above the seneschal cap", "Queue Watch consent where needed"],
  },
  {
    id: "grounds",
    title: "Seasonal Grounds Walkthrough",
    summary: "Walk manor, links, and mews against the season card.",
    steps: ["Open the seasonal queue", "Assign grounds and mews tasks", "Record findings", "Roll unfinished work forward"],
  },
  {
    id: "artisan",
    title: "Dispatch Vetted Artisan via CommissionMarket",
    summary: "Invite a known specialist and hold Lightning escrow.",
    steps: ["Pick a vetted specialist", "Draft the milestone", "Hold escrow", "Release on signed completion"],
  },
];

export const FARES = [
  { op: "Gallery read", sats: 1 },
  { op: "Queue write", sats: 5 },
  { op: "Playbook fetch", sats: 1 },
  { op: "Escrow milestone", sats: 10 },
];

export function gbp(n: number): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n);
}

export function sats(n: number): string {
  return `${new Intl.NumberFormat("en-GB").format(n)} sats`;
}

export function memberById(id: string): FamilyMember | undefined {
  return FAMILY.find((m) => m.id === id);
}
