import { Link } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { PageHeader } from "../components/PageHeader.tsx";
import { ESTATE_SCENES } from "../lib/estateScenes.ts";

const PHOTO = { width: 1152, height: 864 } as const;

const SHOWCASE = [
  { src: ESTATE_SCENES.yacht, label: "Yachts", alt: "Yacht at anchor", position: "62% 48%" },
  { src: ESTATE_SCENES.jet, label: "Planes", alt: "Private jet on a country strip", position: "50% 52%" },
  { src: ESTATE_SCENES.coach, label: "Autos", alt: "Classic coupe on a gravel drive", position: "48% 64%" },
  { src: ESTATE_SCENES.oak, label: "Golf", alt: "Golf green in morning mist", position: "54% 46%" },
  { src: ESTATE_SCENES.falconer, label: "Falconry", alt: "Falcon on a gloved hand", position: "36% 40%" },
] as const;

const CARDS = [
  {
    title: "Principal gallery",
    says: "Houses, yachts, planes, autos, golf, and falconry, scoped by family office.",
  },
  {
    title: "Steward workbench",
    says: "Maintenance, renewals, staff assignments, and public parcel records.",
  },
  {
    title: "People and decisions",
    says: "Contacts, team seats, steward requests, and signed npub responses.",
  },
  {
    title: "Bring-your-own AI",
    says: "One playbook catalog any harness can follow. Your estate. Your AI. Your keys.",
  },
] as const;

export default function Welcome() {
  const { session } = useAppShell();
  return (
    <div className="page stack welcome-page">
      <section className="card welcome-hero">
        <div className="welcome-hero-copy">
          <PageHeader title="Welcome" />
          <p className="muted welcome-lede">
            Sovereign estate operations for a principal and the steward who keeps the folio. Sign in with
            your Nostr identity when you are ready to open the live record.
          </p>
          <div className="nav-row wrap-row welcome-actions">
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
        </div>
        <figure className="welcome-hero-figure">
          <img
            className="welcome-hero-photo"
            src={ESTATE_SCENES.manor}
            alt="Manor house and garden"
            width={PHOTO.width}
            height={PHOTO.height}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
          <figcaption>Houses</figcaption>
        </figure>
      </section>

      <section className="welcome-showcase" aria-label="Estate photographs">
        {SHOWCASE.map((shot) => (
          <figure key={shot.label} className="welcome-shot">
            <img
              src={shot.src}
              alt={shot.alt}
              width={PHOTO.width}
              height={PHOTO.height}
              loading="lazy"
              decoding="async"
              style={{ objectPosition: shot.position }}
            />
            <figcaption>{shot.label}</figcaption>
          </figure>
        ))}
      </section>

      <section className="welcome-grid" aria-label="What FolioSteward keeps">
        {CARDS.map((card) => (
          <article key={card.title} className="card welcome-card">
            <h2 className="display">{card.title}</h2>
            <p className="muted">{card.says}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
