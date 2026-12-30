export function usd(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export function usdExact(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export function varianceLabel(pct: number | null | undefined): string {
  if (pct == null) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function varianceTone(remaining: number, budgeted: number): "ok" | "warn" | "bad" {
  if (budgeted <= 0) return remaining < 0 ? "bad" : "ok";
  if (remaining < 0) return "bad";
  if (remaining < budgeted * 0.1) return "warn";
  return "ok";
}

export function dueTone(nextDue: string, today = new Date().toISOString().slice(0, 10)): "overdue" | "soon" | "later" | "none" {
  if (!nextDue) return "none";
  if (nextDue < today) return "overdue";
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + 14);
  if (nextDue <= soon.toISOString().slice(0, 10)) return "soon";
  return "later";
}
