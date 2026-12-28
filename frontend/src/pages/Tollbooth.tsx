import { useState } from "react";
import { formatSats, parseSats, TOP_UP_AMOUNTS } from "@tollbooth-dpyc/web";
import { useAppShell, useBalance, Wallet, WalletChooser } from "@tollbooth-dpyc/web/react";
import {
  SAMPLE_BALANCE_SATS,
  SAMPLE_CONSUMED_SATS,
  SAMPLE_DEPOSITED_SATS,
  SAMPLE_LEDGER,
  SAMPLE_NPUB,
  SAMPLE_TIER,
  SAMPLE_TRANCHES,
  SAMPLE_WALLETS,
  SAMPLE_WINDOW,
} from "../data/sample.ts";

function signedSats(n: number): string {
  const abs = formatSats(Math.abs(n));
  return n < 0 ? `−${abs}` : `+${abs}`;
}

export default function Tollbooth() {
  const { session, gate, statusState } = useAppShell();
  const { sats } = useBalance();
  const live = session.signedIn && statusState === "ready";
  const [amount, setAmount] = useState(String(TOP_UP_AMOUNTS[1] ?? TOP_UP_AMOUNTS[0] ?? 1_000));
  const [invoiceNote, setInvoiceNote] = useState<string | null>(null);
  const npub = session.signedIn ? session.npub : SAMPLE_NPUB;
  const balance = live && sats != null ? sats : SAMPLE_BALANCE_SATS;
  const remaining = SAMPLE_TRANCHES.filter((t) => t.status === "Active").reduce((sum, t) => sum + t.remainingSats, 0);

  function createSampleInvoice() {
    const parsed = parseSats(amount);
    if (parsed == null) {
      setInvoiceNote("Enter a whole number of sats.");
      return;
    }
    setInvoiceNote(`Sample Lightning / L402 invoice for ${formatSats(parsed)} sats. Sign in with NpubGate to settle.`);
  }

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Tollbooth</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          Patron Account
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Sats balance, credit tranches, and Lightning wallets. Sample preview until Horizon is wired.
        </p>
      </div>

      {live ? (
        <Wallet />
      ) : (
        <>
          <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="sats-balance">
            <div className="meta-row" style={{ marginBottom: "0.55rem" }}>
              <h2 id="sats-balance" className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Sats Balance
              </h2>
              <span className="badge badge-ok">{SAMPLE_TIER}</span>
            </div>
            <p className="sats-hero">
              <span className="num">{formatSats(balance)}</span>
              <span className="muted"> sats</span>
            </p>
            <div className="stat-grid">
              <div>
                <div className="kicker">Deposited</div>
                <div className="num">{formatSats(SAMPLE_DEPOSITED_SATS)}</div>
              </div>
              <div>
                <div className="kicker">Consumed</div>
                <div className="num">{formatSats(SAMPLE_CONSUMED_SATS)}</div>
              </div>
              <div>
                <div className="kicker">Active remaining</div>
                <div className="num">{formatSats(remaining)}</div>
              </div>
              <div>
                <div className="kicker">Window</div>
                <div>{SAMPLE_WINDOW}</div>
              </div>
            </div>
            <div className="meta-row" style={{ marginTop: "0.75rem" }}>
              <span className="muted">Patron npub</span>
              <span className="mono" style={{ fontSize: "0.72rem" }}>
                {npub}
              </span>
            </div>
          </section>

          <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="top-up">
            <h2 id="top-up" className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.55rem" }}>
              Lightning / L402 Top-up
            </h2>
            <div className="nav-row" role="group" aria-label="Top-up amount">
              {TOP_UP_AMOUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={amount === String(n) ? "chip chip-on" : "chip"}
                  onClick={() => setAmount(String(n))}
                >
                  <span className="num">{formatSats(n)}</span>
                </button>
              ))}
            </div>
            <div className="nav-row" style={{ marginTop: "0.7rem" }}>
              <input
                className="field"
                style={{ maxWidth: "10rem" }}
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label="Top-up sats"
              />
              <button type="button" className="chip chip-accent" onClick={createSampleInvoice}>
                Create invoice
              </button>
            </div>
            {invoiceNote ? (
              <p className="muted" style={{ margin: "0.65rem 0 0" }} role="status">
                {invoiceNote}
              </p>
            ) : null}
          </section>
        </>
      )}

      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="tranches">
        <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
          <h2 id="tranches" className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            Tranches
          </h2>
          <span className="badge">{SAMPLE_TIER} · {SAMPLE_WINDOW}</span>
        </div>
        <div className="table-wrap">
          <table className="data data-compact">
            <thead>
              <tr>
                <th>Tranche</th>
                <th>Status</th>
                <th className="num">Remaining</th>
                <th className="num">Amount</th>
                <th className="num">Expires</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_TRANCHES.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.status}</td>
                  <td className="num">{formatSats(row.remainingSats)}</td>
                  <td className="num">{formatSats(row.amountSats)}</td>
                  <td className="num">{row.expires}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="wallets">
        <h2 id="wallets" className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Wallets
        </h2>
        <div className="table-wrap">
          <table className="data data-compact">
            <thead>
              <tr>
                <th>Wallet</th>
                <th>Kind</th>
                <th>Rail</th>
                <th>Status</th>
                <th>Approval</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_WALLETS.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.kind}</td>
                  <td>{row.rail}</td>
                  <td>{row.status}</td>
                  <td>{row.approval}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: "0.8rem" }}>
          <WalletChooser />
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="ledger">
        <h2 id="ledger" className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Recent Sats Activity
        </h2>
        <div className="table-wrap">
          <table className="data data-compact">
            <thead>
              <tr>
                <th>When</th>
                <th>Kind</th>
                <th>Rail</th>
                <th className="num">Sats</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_LEDGER.map((row) => (
                <tr key={row.id}>
                  <td className="num">{row.when}</td>
                  <td>{row.kind}</td>
                  <td>{row.rail}</td>
                  <td className="num">{signedSats(row.sats)}</td>
                  <td className="num">{formatSats(row.balanceSats)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!session.signedIn ? (
        <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="patron-signin">
          <h2 id="patron-signin" className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.55rem" }}>
            Patron Sign-in
          </h2>
          <p className="muted" style={{ marginTop: 0 }}>
            NpubGate sign-in is optional. Sample exploration stays open.
          </p>
          {gate}
        </section>
      ) : null}
    </div>
  );
}
