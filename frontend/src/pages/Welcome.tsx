import { Link } from "react-router-dom";
import { LanguageChooser, useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { PageHeader } from "../components/PageHeader.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { ESTATE_SCENES } from "../lib/estateScenes.ts";

const PHOTO = { width: 1152, height: 864 } as const;

const SHOWCASE = [
  { src: ESTATE_SCENES.yacht, key: "yachts", position: "62% 48%" },
  { src: ESTATE_SCENES.jet, key: "planes", position: "50% 52%" },
  { src: ESTATE_SCENES.coach, key: "autos", position: "48% 64%" },
  { src: ESTATE_SCENES.oak, key: "golf", position: "54% 46%" },
  { src: ESTATE_SCENES.falconer, key: "falconry", position: "36% 40%" },
] as const;

const CARDS = ["gallery", "workbench", "people", "ai"] as const;

export default function Welcome() {
  const { session } = useAppShell();
  const t = useT(FOLIO_NS);
  return (
    <div className="page stack welcome-page">
      <LanguageChooser />
      <section className="card welcome-hero">
        <div className="welcome-hero-copy">
          <PageHeader title={t("welcome.title")} />
          <p className="muted welcome-lede">
            {t("welcome.lede")}
          </p>
          <div className="nav-row wrap-row welcome-actions">
            {session.signedIn ? (
              <Link to="/" className="chip chip-accent">
                {t("welcome.open")}
              </Link>
            ) : (
              <Link to="/signin" className="chip chip-accent">
                {t("welcome.signIn")}
              </Link>
            )}
            <Link to="/harness" className="chip">
              {t("welcome.playbooks")}
            </Link>
          </div>
        </div>
        <figure className="welcome-hero-figure">
          <img
            className="welcome-hero-photo"
            src={ESTATE_SCENES.manor}
            alt={t("welcome.houses.alt")}
            width={PHOTO.width}
            height={PHOTO.height}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
          <figcaption>{t("welcome.houses")}</figcaption>
        </figure>
      </section>

      <section className="welcome-showcase" aria-label={t("welcome.photos")}>
        {SHOWCASE.map((shot) => (
          <figure key={shot.key} className="welcome-shot">
            <img
              src={shot.src}
              alt={t(`welcome.${shot.key}.alt`)}
              width={PHOTO.width}
              height={PHOTO.height}
              loading="lazy"
              decoding="async"
              style={{ objectPosition: shot.position }}
            />
            <figcaption>{t(`welcome.${shot.key}`)}</figcaption>
          </figure>
        ))}
      </section>

      <section className="welcome-grid" aria-label={t("welcome.keeps")}>
        {CARDS.map((card) => (
          <article key={card} className="card welcome-card">
            <h2 className="display">{t(`welcome.${card}`)}</h2>
            <p className="muted">{t(`welcome.${card}.says`)}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
