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

export type RolodexCategory = "Accountants" | "Legal" | "Banks" | "Clergy" | "Family";

export interface CustomField {
  key: string;
  value: string;
}

export interface RolodexEntry {
  id: string;
  category: RolodexCategory;
  name: string;
  role: string;
  npub: string;
  nip05?: string;
  notes?: string;
  customFields: CustomField[];
}

export interface FamilyMember {
  id: string;
  name: string;
  seat: string;
  poa: string;
  poaStatus: string;
  authority: string;
}

export type DecisionStatus = "Pending" | "Approved" | "Declined" | "Deferred" | "Withdrawn";
export type DeliveryPath = "Secure Courier" | "Pricing Studio Watch";

export interface Decision {
  id: string;
  title: string;
  matter: string;
  question: string;
  options: string[];
  deciderId: string;
  requesterNpub: string;
  urgency: "High" | "Medium" | "Low";
  due: string;
  budgetGbp?: number;
  satsImpact?: number;
  delivery: DeliveryPath;
  status: DecisionStatus;
  requestedAt: string;
  respondedAt?: string;
  responseChoice?: string;
  responseNote?: string;
  signedByNpub?: string;
}

export interface Playbook {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

export const SAMPLE_NPUB = "npub1foliosteardsample000000000000000000000000000000000";
export const SAMPLE_SENESCHAL_NPUB = "npub1seneschalsample00000000000000000000000000000000";
export const SAMPLE_PRINCIPAL_NPUB = "npub1principalsample0000000000000000000000000000000";
export const SAMPLE_SPOUSE_NPUB = "npub1spousesample00000000000000000000000000000000000";
export const SAMPLE_HEIR_NPUB = "npub1heirsample000000000000000000000000000000000000";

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

export const FAMILY: FamilyMember[] = [
  { id: "principal", name: "Principal", seat: "Asset owner", poa: "General · Property · Financial", poaStatus: "Current", authority: "All classes · spend above £25,000 · Aviation & Yacht" },
  { id: "spouse", name: "Spouse / Master Gardener", seat: "Manor grounds", poa: "Property", poaStatus: "Current", authority: "Manor Grounds & Cottage up to £15,000" },
  { id: "seneschal", name: "Seneschal", seat: "Steward", poa: "Financial (limited)", poaStatus: "Current", authority: "Routine care below £2,500" },
  { id: "heir", name: "Heir", seat: "Family", poa: "Healthcare", poaStatus: "Lodged", authority: "No asset spend authority" },
];

export const ROLODEX_SEED: RolodexEntry[] = [
  {
    id: "a1",
    category: "Accountants",
    name: "Windrush Tax",
    role: "Family-office CPA",
    npub: "npub1acctsample000000000000000000000000000000000c0tw",
    nip05: "cpa@windrush.example",
    notes: "Year-end pack.",
    customFields: [{ key: "Retainer", value: "Year-end pack" }, { key: "Jurisdiction", value: "England & Wales" }],
  },
  {
    id: "a2",
    category: "Accountants",
    name: "Bibury Fiduciary",
    role: "Trust tax",
    npub: "npub1taxsample00000000000000000000000000000000man0r",
    notes: "Quarterly trust filings.",
    customFields: [{ key: "Retainer", value: "Quarterly" }],
  },
  {
    id: "a3",
    category: "Legal",
    name: "Inn Chambers",
    role: "Trust & estate",
    npub: "npub1legalsample0000000000000000000000000000000tr5t",
    nip05: "trust@inn.example",
    customFields: [{ key: "Retainer", value: "On call" }],
  },
  {
    id: "a4",
    category: "Legal",
    name: "Harbour Note",
    role: "Maritime counsel",
    npub: "npub1seasample000000000000000000000000000000000h4lc",
    notes: "Yacht refit watch.",
    customFields: [{ key: "Flag", value: "UK / Malta" }],
  },
  {
    id: "a5",
    category: "Legal",
    name: "Kemble Brief",
    role: "Aviation counsel",
    npub: "npub1airsample000000000000000000000000000000000c0tw",
    customFields: [{ key: "Retainer", value: "CAMO review" }],
  },
  {
    id: "a6",
    category: "Banks",
    name: "Cotswold Private",
    role: "Private banking",
    npub: "npub1banksample00000000000000000000000000000000pr1v",
    customFields: [{ key: "Desk", value: "Custody" }],
  },
  {
    id: "a7",
    category: "Banks",
    name: "Manor Title",
    role: "Title & escrow",
    npub: "npub1titlesample0000000000000000000000000000000escw",
    customFields: [{ key: "Registry", value: "HM Land Registry" }],
  },
  {
    id: "c1",
    category: "Clergy",
    name: "Fr. Edmund Hale",
    role: "Family chaplain",
    npub: "npub1chaplainsample00000000000000000000000000000hale",
    nip05: "chaplain@bibury.example",
    notes: "Household chapel offices and pastoral counsel.",
    customFields: [{ key: "Chapel", value: "Bibury Stone Manor" }],
  },
  {
    id: "c2",
    category: "Clergy",
    name: "Rev. Clara Ashcombe",
    role: "Parish priest",
    npub: "npub1parishsample000000000000000000000000000000clara",
    nip05: "parish@stmarybibury.example",
    notes: "Parish of St Mary, Bibury. Charitable disbursements.",
    customFields: [{ key: "Parish", value: "St Mary, Bibury" }],
  },
  {
    id: "principal",
    category: "Family",
    name: "Principal",
    role: "Asset owner",
    npub: SAMPLE_PRINCIPAL_NPUB,
    notes: "General, property, and financial POA. Current.",
    customFields: [{ key: "Authority", value: "All classes · spend above £25,000" }],
  },
  {
    id: "spouse",
    category: "Family",
    name: "Spouse / Master Gardener",
    role: "Manor grounds",
    npub: SAMPLE_SPOUSE_NPUB,
    notes: "Property POA. Current.",
    customFields: [{ key: "Authority", value: "Manor Grounds & Cottage up to £15,000" }],
  },
  {
    id: "seneschal",
    category: "Family",
    name: "Seneschal",
    role: "Steward",
    npub: SAMPLE_SENESCHAL_NPUB,
    notes: "Limited financial POA. Current.",
    customFields: [{ key: "Authority", value: "Routine care below £2,500" }],
  },
  {
    id: "heir",
    category: "Family",
    name: "Heir",
    role: "Family",
    npub: SAMPLE_HEIR_NPUB,
    notes: "Healthcare POA lodged. No asset spend authority.",
    customFields: [],
  },
];

export const DECISIONS_SEED: Decision[] = [
  {
    id: "d1",
    title: "Slate roof restoration escrow",
    matter: "Bibury Stone Manor",
    question: "Authorise £14,500 escrow for Cotswold slate roof restoration?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "principal",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "High",
    due: "2027-01-15",
    budgetGbp: 14_500,
    delivery: "Pricing Studio Watch",
    status: "Pending",
    requestedAt: "2026-12-26T09:14:00Z",
  },
  {
    id: "d2",
    title: "Holt & Sons retainer",
    matter: "Bibury Stone Manor",
    question: "Renew the Cotswold stonemason retainer for the spring season?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "spouse",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "Medium",
    due: "2026-12-20",
    budgetGbp: 4_800,
    delivery: "Secure Courier",
    status: "Approved",
    requestedAt: "2026-12-12T11:02:00Z",
    respondedAt: "2026-12-13T16:40:00Z",
    responseChoice: "Approve",
    responseNote: "Keep Holt on the spring pointing programme.",
    signedByNpub: SAMPLE_SPOUSE_NPUB,
  },
  {
    id: "d3",
    title: "Chapel roof alms",
    matter: "Bibury Chapel",
    question: "Release the Christmas chapel disbursement to the parish fabric fund?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "c2",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "Medium",
    due: "2026-12-31",
    satsImpact: 180_000,
    delivery: "Secure Courier",
    status: "Pending",
    requestedAt: "2026-12-27T08:30:00Z",
  },
  {
    id: "d4",
    title: "Yacht refit deposit",
    matter: "SY Halcyon",
    question: "Hold the £38,000 refit deposit with maritime counsel on the matrix?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "principal",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "High",
    due: "2027-01-10",
    budgetGbp: 38_000,
    delivery: "Pricing Studio Watch",
    status: "Deferred",
    requestedAt: "2026-12-18T14:05:00Z",
    respondedAt: "2026-12-19T10:22:00Z",
    responseChoice: "Defer",
    responseNote: "Wait for the rig survey.",
    signedByNpub: SAMPLE_PRINCIPAL_NPUB,
  },
  {
    id: "d5",
    title: "Night watch overtime",
    matter: "Household payroll",
    question: "Approve December night-watch overtime?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "seneschal",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "Low",
    due: "2026-12-22",
    satsImpact: 48_000,
    delivery: "Secure Courier",
    status: "Declined",
    requestedAt: "2026-12-20T19:11:00Z",
    respondedAt: "2026-12-21T07:45:00Z",
    responseChoice: "Decline",
    responseNote: "Cover from the weekly rota.",
    signedByNpub: SAMPLE_SENESCHAL_NPUB,
  },
  {
    id: "d6",
    title: "Heir travel consent",
    matter: "Family",
    question: "Authorise heir travel spend for the January visit?",
    options: ["Approve", "Decline", "Defer"],
    deciderId: "principal",
    requesterNpub: SAMPLE_SENESCHAL_NPUB,
    urgency: "Low",
    due: "2026-12-28",
    delivery: "Pricing Studio Watch",
    status: "Withdrawn",
    requestedAt: "2026-12-15T12:00:00Z",
    respondedAt: "2026-12-16T09:00:00Z",
    responseNote: "Withdrawn; visit postponed.",
  },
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

export const SAMPLE_BALANCE_SATS = 12_480;
export const SAMPLE_DEPOSITED_SATS = 25_000;
export const SAMPLE_CONSUMED_SATS = 12_520;
export const SAMPLE_TIER = "Patron";
export const SAMPLE_WINDOW = "7-day tranche window";

export interface SampleTranche {
  id: string;
  name: string;
  amountSats: number;
  remainingSats: number;
  created: string;
  expires: string;
  status: "Active" | "Queued";
}

export interface SampleLedgerRow {
  id: string;
  when: string;
  kind: string;
  rail: string;
  sats: number;
  balanceSats: number;
}

export interface SampleWallet {
  id: string;
  name: string;
  kind: string;
  rail: string;
  status: string;
  approval: string;
}

export const SAMPLE_TRANCHES: SampleTranche[] = [
  {
    id: "t1",
    name: "Manor",
    amountSats: 10_000,
    remainingSats: 8_420,
    created: "2026-12-22",
    expires: "2026-12-29",
    status: "Active",
  },
  {
    id: "t2",
    name: "Seed",
    amountSats: 5_000,
    remainingSats: 4_060,
    created: "2026-12-20",
    expires: "2026-12-27",
    status: "Active",
  },
  {
    id: "t3",
    name: "Reserve",
    amountSats: 10_000,
    remainingSats: 10_000,
    created: "2026-12-28",
    expires: "2027-01-04",
    status: "Queued",
  },
];

export const SAMPLE_LEDGER: SampleLedgerRow[] = [
  { id: "l1", when: "2026-12-27 18:12", kind: "Top-up", rail: "Lightning / L402", sats: 10_000, balanceSats: 12_480 },
  { id: "l2", when: "2026-12-27 09:04", kind: "Playbook fetch", rail: "api_sats", sats: -1, balanceSats: 2_480 },
  { id: "l3", when: "2026-12-26 16:41", kind: "Queue write", rail: "api_sats", sats: -5, balanceSats: 2_481 },
  { id: "l4", when: "2026-12-26 11:18", kind: "Gallery read", rail: "api_sats", sats: -1, balanceSats: 2_486 },
  { id: "l5", when: "2026-12-22 08:00", kind: "Top-up", rail: "Lightning / L402", sats: 5_000, balanceSats: 2_487 },
];

export const SAMPLE_WALLETS: SampleWallet[] = [
  { id: "w1", name: "Phoenix", kind: "Lightning", rail: "BOLT11", status: "Ready", approval: "Manual" },
  { id: "w2", name: "Alby Hub", kind: "NWC · NIP-47", rail: "Nostr Wallet Connect", status: "Connected", approval: "Watch" },
  { id: "w3", name: "Strike", kind: "Lightning", rail: "L402", status: "Ready", approval: "Manual" },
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
