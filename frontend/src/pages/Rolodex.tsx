import { useMemo, useState } from "react";
import { ADVISORS, FAMILY, type AdvisorCategory } from "../data/sample.ts";

const CATS: Array<AdvisorCategory | "All"> = ["All", "Accountants", "Legal", "Banks"];

export default function Rolodex() {
  const [category, setCategory] = useState<(typeof CATS)[number]>("All");
  const advisors = useMemo(
    () => (category === "All" ? ADVISORS : ADVISORS.filter((a) => a.category === category)),
    [category],
  );

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Rolodex</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          Family Governance
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Sample directory. Live Neon wiring comes next.
        </p>
      </div>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Trusted Advisors
        </h2>
        <div className="nav-row" style={{ marginBottom: "0.7rem" }} role="group" aria-label="Advisor category">
          {CATS.map((c) => (
            <button key={c} type="button" className={category === c ? "chip chip-on" : "chip"} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="two">
          {advisors.map((a) => (
            <article key={a.id} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
              <div className="kicker">{a.category}</div>
              <strong>{a.role}</strong>
              <div>{a.firm}</div>
              <div className="muted">{a.jurisdiction}</div>
              <div className="mono" style={{ fontSize: "0.75rem" }}>
                {a.handle}
              </div>
              <div className="muted">{a.retainer}</div>
            </article>
          ))}
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Family, POA & Authority
        </h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Member</th>
                <th>Seat</th>
                <th>POA</th>
                <th>Status</th>
                <th>Authority</th>
              </tr>
            </thead>
            <tbody>
              {FAMILY.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.seat}</td>
                  <td>{m.poa}</td>
                  <td>{m.poaStatus}</td>
                  <td style={{ whiteSpace: "normal" }}>{m.authority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
