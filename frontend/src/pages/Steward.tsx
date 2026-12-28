import { useMemo, useState } from "react";
import { PAYROLL, QUEUE, RENEWALS, SPECIALISTS, gbp, sats } from "../data/sample.ts";

const PRIORITIES = ["All", "High", "Medium", "Low"] as const;
const STATUSES = ["All", "Open", "Booked", "Waiting"] as const;

export default function Steward() {
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("All");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return QUEUE.filter((item) => {
      if (priority !== "All" && item.priority !== priority) return false;
      if (status !== "All" && item.status !== status) return false;
      if (!q) return true;
      return `${item.asset} ${item.task} ${item.assignee}`.toLowerCase().includes(q);
    });
  }, [priority, status, query]);

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Steward</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          Seneschal Workbench
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Sample operations queue. Live Neon wiring comes next.
        </p>
      </div>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Maintenance & Seasonal Walkthrough Queue
        </h2>
        <div className="nav-row" style={{ marginBottom: "0.7rem" }}>
          <input
            className="field"
            style={{ maxWidth: "16rem" }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter"
            aria-label="Filter queue"
          />
          {PRIORITIES.map((p) => (
            <button key={p} type="button" className={priority === p ? "chip chip-on" : "chip"} onClick={() => setPriority(p)}>
              {p}
            </button>
          ))}
          {STATUSES.map((s) => (
            <button key={s} type="button" className={status === s ? "chip chip-on" : "chip"} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Task</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th className="num">Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>{item.asset}</td>
                  <td>{item.task}</td>
                  <td>{item.priority}</td>
                  <td>{item.assignee}</td>
                  <td className="num">{item.due}</td>
                  <td>{item.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Upcoming Renewals & Warranties
        </h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Cover</th>
                <th>Asset</th>
                <th>Renews</th>
                <th className="num">Days</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {RENEWALS.map((row) => (
                <tr key={row.id}>
                  <td>{row.cover}</td>
                  <td>{row.asset}</td>
                  <td className="num">{row.renews}</td>
                  <td className="num">{row.days}</td>
                  <td className="num">{gbp(row.amountGbp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="two">
        <section className="card" style={{ padding: "0.9rem" }}>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.35rem" }}>
            CommissionMarket
          </h2>
          <p className="muted" style={{ margin: "0 0 0.7rem" }}>
            Invite-only specialists. Lightning escrow milestones. No public directory.
          </p>
          <div className="stack">
            {SPECIALISTS.map((s) => (
              <article key={s.id} className="consent">
                <strong>{s.name}</strong>
                <div className="muted">{s.craft}</div>
                <div className="meta-row">
                  <span>{s.milestone}</span>
                  <span className="num">{gbp(s.escrowGbp)}</span>
                </div>
                <span className="badge">{s.status}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="card" style={{ padding: "0.9rem" }}>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.35rem" }}>
            Purser
          </h2>
          <p className="muted" style={{ margin: "0 0 0.7rem" }}>
            Recurring Lightning retainers and household payroll.
          </p>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Cadence</th>
                  <th>Settled</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {PAYROLL.map((row) => (
                  <tr key={row.id}>
                    <td>{row.role}</td>
                    <td>{row.cadence}</td>
                    <td className="num">{row.lastSettled}</td>
                    <td className="num">{sats(row.amountSats)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
