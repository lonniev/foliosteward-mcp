import { useState } from "react";
import { BalanceAndTopUp, useAppShell } from "@tollbooth-dpyc/web/react";
import { FARES, SAMPLE_NPUB } from "../data/sample.ts";

export default function Overview() {
  const { session, gate, statusState } = useAppShell();
  const [sovereign, setSovereign] = useState(true);
  const [drawer, setDrawer] = useState(true);

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Overview</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          FolioSteward
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Sample preview until the live Horizon MCP is connected.
        </p>
      </div>

      <section className="card" style={{ padding: "0.9rem" }}>
        <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            Compared with EstateSpace
          </h2>
          <button type="button" className="chip" onClick={() => setSovereign((v) => !v)}>
            {sovereign ? "Quietly Sovereign" : "Explicitly No-KYC"}
          </button>
        </div>
        <div className="two">
          <article className="card-2" style={{ padding: "0.8rem", borderRadius: "0.75rem" }}>
            <div className="kicker">FolioSteward</div>
            <ul>
              <li>Bring-your-own AI harness</li>
              <li>{sovereign ? "Quietly sovereign Nostr identity" : "Explicitly No-KYC Nostr identity"}</li>
              <li>Lightning pay-as-you-go</li>
              <li>CommissionMarket + Purser</li>
            </ul>
          </article>
          <article className="card-2" style={{ padding: "0.8rem", borderRadius: "0.75rem" }}>
            <div className="kicker">EstateSpace</div>
            <ul>
              <li>Lily, an in-app assistant</li>
              <li>Vendor account and KYC</li>
              <li>Seat subscription</li>
              <li>Closed vendor directory</li>
            </ul>
          </article>
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <div className="meta-row">
          <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            Tollbooth Economics
          </h2>
          <button type="button" className="chip" onClick={() => setDrawer((v) => !v)}>
            {drawer ? "Hide" : "Show"}
          </button>
        </div>
        {drawer ? (
          <div className="drawer" style={{ marginTop: "0.8rem" }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Preview mode. Patron npub, tranche balance, L402 Lightning top-up, and per-operation fares.
              {statusState !== "ready" ? " Horizon MCP is not connected yet." : ""}
            </p>
            <div className="meta-row" style={{ marginTop: "0.7rem" }}>
              <span className="muted">Sample npub</span>
              <span className="mono" style={{ fontSize: "0.72rem" }}>
                {session.signedIn ? session.npub : SAMPLE_NPUB}
              </span>
            </div>
            <div className="table-wrap" style={{ margin: "0.7rem 0" }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th className="num">Fare</th>
                  </tr>
                </thead>
                <tbody>
                  {FARES.map((f) => (
                    <tr key={f.op}>
                      <td>{f.op}</td>
                      <td className="num">{f.sats} sat</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {session.signedIn ? (
              <BalanceAndTopUp />
            ) : (
              <div>
                <p className="muted">NpubGate sign-in is optional. Sample exploration stays open.</p>
                {gate}
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
