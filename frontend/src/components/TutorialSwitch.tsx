import { tourTarget, useT, useTourSwitch } from "@tollbooth-dpyc/web/react";
import { FOLIO_NS } from "../i18n/register.ts";

/** On, every page offers its tour once. Off, none does. */
export function TutorialSwitch() {
  const tutorial = useTourSwitch();
  const t = useT(FOLIO_NS);
  return (
    <section className="card account-card" {...tourTarget("account.tutorial")}>
      <h2 className="display">{t("tutorial.title")}</h2>
      <label className="tutorial-switch">
        <input type="checkbox" checked={tutorial.on} onChange={(event) => tutorial.setOn(event.target.checked)} />
        <span className="muted">{t("tutorial.says")}</span>
      </label>
    </section>
  );
}
