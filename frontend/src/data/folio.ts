export type OfficeId = string;

export interface FamilyOffice {
  id: OfficeId;
  name: string;
  short: string;
  principal: string;
  place: string;
  yourRoles?: string[];
}

export type AssetId = string;

export interface Asset {
  id: AssetId;
  officeId: OfficeId;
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
  officeId: OfficeId;
  asset: string;
  task: string;
  priority: "High" | "Medium" | "Low";
  assignee: string;
  due: string;
  status: "Open" | "Booked" | "Waiting";
}

export type RolodexCategory = "Accountants" | "Legal" | "Banks" | "Clergy" | "Family";

export interface CustomField {
  key: string;
  value: string;
}

export interface RolodexEntry {
  id: string;
  officeId: OfficeId;
  category: RolodexCategory;
  name: string;
  role: string;
  npub: string;
  nip05?: string;
  notes?: string;
  customFields: CustomField[];
}

export type DecisionStatus = "Pending" | "Approved" | "Declined" | "Deferred" | "Withdrawn";
export type DeliveryPath = "Secure Courier" | "Pricing Studio Watch";

export interface Decision {
  id: string;
  officeId: OfficeId;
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

export type StaffStatus = "Available" | "Dispatched" | "Off-duty";
export type DispatchStatus = "Queued" | "Dispatched" | "In Progress" | "Done";

export interface StaffMember {
  id: string;
  officeId: OfficeId;
  name: string;
  role: string;
  npub: string;
  status: StaffStatus;
  notes?: string;
  customFields: CustomField[];
}

export interface Dispatch {
  id: string;
  officeId: OfficeId;
  title: string;
  estate: string;
  staffId: string;
  status: DispatchStatus;
  due: string;
  /** The SOP to follow, or empty. */
  sopId: string;
}

export interface Playbook {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  body?: string;
}

export function gbp(n: number): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n);
}

export function usd(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}
