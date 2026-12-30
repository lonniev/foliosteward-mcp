import { Link } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";

const CARDS = [
  {
    title: "Principal gallery",
    says: "Photo cards for houses, yachts, planes, autos, golf courses, and falconries, scoped by family office.",
  },
  {
    title: "Steward workbench",
    says: "Maintenance, renewals, staff assignments, and public parcel records for the steward who keeps the folio.",
  },
  {
    title: "People and decisions",
    says: "One list of contacts and team seats, with steward requests and signed npub responses.",
  },
  {
    title: "Bring-your-own AI",
    says: "One canonical playbook catalog any harness can follow. Your estate. Your AI. Your keys.",
  },
] as const;

export default function Welcome() {
  const { session } = useAppShell();
  return (
    <div className="page stack">
      <section className="card welcome-hero">
        <div className="kicker">Welcome</div>
        <h1 className="display" style={{ fontSize: "2rem", margin: "0.2rem 0 0.45rem" }}>
          FolioSteward
        </h1>
        <p className="muted" style={{ margin: 0, maxWidth: "40rem" }}>
          Sovereign estate operations for a principal and the steward who keeps the folio. Sign in with
          your Nostr identity when you are ready to open the live record.
        </p>
        <div className="nav-row" style={{ marginTop: "1rem" }}>
          {session.signedIn ? (
            <Link to="/" className="chip chip-accent">
              Open the folio
            </Link>
          ) : (
            <Link to="/signin" className="chip chip-accent">
              Sign in
            </Link>
          )}
          <Link to="/harness" className="chip">
            Playbooks
          </Link>
        </div>
      </section>
      <section className="welcome-grid" aria-label="What FolioSteward keeps">
        {CARDS.map((card) => (
          <article key={card.title} className="card" style={{ padding: "0.95rem 1rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.4rem" }}>
              {card.title}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {card.says}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
