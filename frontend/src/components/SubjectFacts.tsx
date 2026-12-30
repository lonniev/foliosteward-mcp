import { useEffect, useState } from "react";
import {
  folioSubjectRef,
  budgetSummary,
  listBookings,
  listSops,
  listStakeholders,
  listValuations,
  type BudgetSummary,
  type LiveBooking,
  type LiveSop,
  type LiveStakeholder,
} from "../lib/mcp.ts";
import { usdExact, varianceLabel } from "../lib/money.ts";

export interface SubjectEconomics {
  estimated_value_usd?: number | null;
  valuation_source?: string;
  valuation_as_of?: string;
  monthly_income_usd?: number | null;
  monthly_carrying_cost_usd?: number | null;
}

function usd(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function netCash(row: SubjectEconomics): number | null {
  if (row.monthly_income_usd == null && row.monthly_carrying_cost_usd == null) return null;
  return (row.monthly_income_usd ?? 0) - (row.monthly_carrying_cost_usd ?? 0);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function upcoming(rows: LiveBooking[]): LiveBooking[] {
  const today = todayIso();
  return rows
    .filter((row) => row.status !== "canceled" && (row.ends_on || "").slice(0, 10) >= today)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.id.localeCompare(b.id));
}

/** Economics, stakeholders, and upcoming stays. Unpriced tools leave the card intact. */
export function SubjectFacts({
  officeId,
  kind,
  id,
  economics,
}: {
  officeId: string;
  kind: "property" | "asset";
  id: string;
  economics: SubjectEconomics;
}) {
  const [stakeholders, setStakeholders] = useState<LiveStakeholder[]>([]);
  const [bookings, setBookings] = useState<LiveBooking[]>([]);
  const [valuationCount, setValuationCount] = useState<number | null>(null);
  const [sops, setSops] = useState<LiveSop[]>([]);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const subjectRef = folioSubjectRef(officeId, kind, id);
  const cash = netCash(economics);
  const hasEconomics =
    economics.estimated_value_usd != null || cash != null || Boolean(economics.valuation_source) || Boolean(economics.valuation_as_of);

  useEffect(() => {
    let cancelled = false;
    setStakeholders([]);
    setBookings([]);
    setValuationCount(null);
    setSops([]);
    setBudget(null);
    void Promise.allSettled([
      listStakeholders(officeId, subjectRef),
      listBookings(officeId, subjectRef),
      listValuations(officeId, subjectRef),
      listSops(officeId, { subject_ref: subjectRef }),
      budgetSummary(officeId, { subject_ref: subjectRef }),
    ]).then(([holders, stays, values, manuals, summary]) => {
      if (cancelled) return;
      if (holders.status === "fulfilled") setStakeholders(holders.value.rows);
      if (stays.status === "fulfilled") setBookings(upcoming(stays.value.rows));
      if (values.status === "fulfilled") setValuationCount(values.value.total);
      if (manuals.status === "fulfilled") setSops(manuals.value.rows);
      if (summary.status === "fulfilled") setBudget(summary.value);
    });
    return () => {
      cancelled = true;
    };
  }, [officeId, subjectRef]);

  const upcomingSops = sops
    .filter((row) => row.next_due)
    .sort((a, b) => String(a.next_due).localeCompare(String(b.next_due)))
    .slice(0, 5);
  if (!hasEconomics && stakeholders.length === 0 && bookings.length === 0 && !valuationCount && upcomingSops.length === 0 && !(budget && budget.rows.length)) return null;

  return (
    <section className="subject-facts" aria-label="Holdings">
      {hasEconomics || valuationCount ? (
        <dl className="record-dl">
          {economics.estimated_value_usd != null ? (
            <div>
              <dt>Value</dt>
              <dd className="num">{usd(economics.estimated_value_usd)}</dd>
            </div>
          ) : null}
          {economics.valuation_source ? (
            <div>
              <dt>Source</dt>
              <dd>{economics.valuation_source}</dd>
            </div>
          ) : null}
          {economics.valuation_as_of ? (
            <div>
              <dt>As of</dt>
              <dd className="num">{economics.valuation_as_of}</dd>
            </div>
          ) : null}
          {cash != null ? (
            <div>
              <dt>Net / mo</dt>
              <dd className="num">{usd(cash)}</dd>
            </div>
          ) : null}
          {valuationCount ? (
            <div>
              <dt>Values</dt>
              <dd className="num">{valuationCount}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {stakeholders.length ? (
        <div>
          <div className="kicker">Stakeholders</div>
          <ul className="fact-list">
            {stakeholders.map((row) => (
              <li key={row.id} className="meta-row">
                <span>
                  {row.name} · {row.role.replaceAll("_", " ")}
                </span>
                <span className="num">{row.ownership_pct != null ? `${row.ownership_pct}%` : row.status}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {upcomingSops.length ? (
        <div>
          <div className="kicker">SOPs</div>
          <ul className="fact-list">
            {upcomingSops.map((row) => (
              <li key={row.id} className="meta-row">
                <span>{row.title}</span>
                <span className="num">{row.next_due}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {budget && budget.rows.length ? (
        <div>
          <div className="kicker">Budget {budget.fiscal_year}</div>
          <dl className="record-dl">
            <div>
              <dt>Budgeted</dt>
              <dd className="num">{usdExact(budget.total.budgeted)}</dd>
            </div>
            <div>
              <dt>Actual</dt>
              <dd className="num">{usdExact(budget.total.paid)}</dd>
            </div>
            <div>
              <dt>Remaining</dt>
              <dd className="num">{usdExact(budget.total.remaining)}</dd>
            </div>
            <div>
              <dt>Variance</dt>
              <dd className="num">{varianceLabel(budget.total.variance_pct)}</dd>
            </div>
          </dl>
        </div>
      ) : null}
      {bookings.length ? (
        <div>
          <div className="kicker">Upcoming</div>
          <ul className="fact-list">
            {bookings.map((row) => (
              <li key={row.id} className="meta-row">
                <span>
                  {row.holder_name} · {row.kind.replaceAll("_", " ")}
                </span>
                <span className="num">
                  {row.starts_on.slice(0, 10)} – {row.ends_on.slice(0, 10)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
