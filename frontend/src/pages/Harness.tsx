import { useState } from "react";
import { tollboothConfig } from "@tollbooth-dpyc/web";
import { MarkdownText } from "@tollbooth-dpyc/web/markdown";
import { tourTarget, useLanguage, useT } from "@tollbooth-dpyc/web/react";
import type { Playbook } from "../data/folio.ts";
import { CopyLine } from "../components/CopyLine.tsx";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PlaybookJourney } from "../components/PlaybookJourney.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { everyPage, getPlaybook, listPlaybooks } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";

/** One playbook. The catalog lists only its title and summary, so this opens the rest. */
function PlaybookText({ playbook }: { playbook: Playbook }) {
  const opened = useFolioLoad<Playbook>(true, `playbook:${playbook.id}`, () => getPlaybook(playbook.id), "This playbook could not be opened.");
  if (opened.failed) return <FolioNotice fault={opened.fault} onRetry={opened.retry} />;
  if (!opened.data) return <p className="muted" style={{ margin: 0 }}>{playbook.summary}</p>;
  return <MarkdownText text={opened.data.body?.trim() || `# ${playbook.title}\n\n${playbook.summary}`} />;
}

export default function Harness() {
  const t = useT(FOLIO_NS);
  const { language } = useLanguage();
  const [playbookId, setPlaybookId] = useState("");
  const folio = useFolioLoad<Playbook[]>(true, "playbooks", () => everyPage(listPlaybooks));
  const playbooks = folio.data ?? [];
  useFolioTour("harness", Boolean(folio.data));
  const playbook = playbooks.find((p) => p.id === playbookId) ?? playbooks[0];

  return (
    <div className="page stack">
      <div>
        <PageHeader title={t("link.harness")} />
        <div className="harness-lead">
          <p>{t("harness.lead")}</p>
          <p>{t("harness.intro")}</p>
        </div>
      </div>

      <PlaybookJourney />

      <section className="harness-choice" aria-label={t("harness.why")}>
        <article>
          <h2>{t("harness.elsewhere")}</h2>
          <p>
            {t("harness.elsewhere.says")}
          </p>
        </article>
        <article className="is-ours">
          <h2>{t("harness.here")}</h2>
          <p>
            {t("harness.here.says")}
          </p>
        </article>
      </section>

      <section className="card harness-start" aria-labelledby="harness-start">
        <h2 id="harness-start" className="display">{t("harness.start")}</h2>
        <ol>
          <li {...tourTarget("harness.connect")}>
            <h3>{t("harness.connect")}</h3>
            <p>{t("harness.connect.says")}</p>
            <CopyLine label={t("harness.copy.address")} text={`${tollboothConfig().operatorUrl}/mcp`} />
          </li>
          <li>
            <h3>{t("harness.hello")}</h3>
            <p>{t("harness.hello.says")}</p>
            <CopyLine label={t("harness.copy.greeting")} text={t("harness.greeting")} />
          </li>
          <li>
            <h3>{t("harness.ask")}</h3>
            <p>{t("harness.ask.says")}</p>
          </li>
        </ol>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.3rem" }}>
          {t("harness.choose")}
        </h2>
        <p className="muted" style={{ margin: "0 0 0.8rem" }}>
          {t("harness.choose.says")}
        </p>
        {language === "en" ? null : <p className="muted" style={{ margin: "0 0 0.8rem" }}>{t("harness.english")}</p>}
        {folio.failed ? (
          <FolioNotice fault={folio.fault} onRetry={folio.retry} />
        ) : folio.loading ? (
          <p className="muted" style={{ margin: 0 }}>
            {t("harness.opening")}
          </p>
        ) : playbooks.length === 0 ? (
          <EmptyState scene="jet" title={t("harness.none")} />
        ) : (
          <>
            <select
              className="field"
              {...tourTarget("harness.choose")}
              aria-label={t("harness.playbook")}
              style={{ marginBottom: "0.8rem" }}
              value={playbook?.id ?? ""}
              onChange={(event) => setPlaybookId(event.target.value)}
            >
              {playbooks.map((p) => <option lang="en" key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            {playbook ? (
              <div className="harness-say" {...tourTarget("harness.say")}>
                <span className="kicker">{t("harness.say")}</span>
                <CopyLine label={t("harness.copy.request")} text={t("harness.request", { title: playbook.title })} />
              </div>
            ) : null}
            {playbook ? (
              <article lang="en" className="playbook" style={{ padding: "0.85rem" }} aria-live="polite">
                <PlaybookText key={playbook.id} playbook={playbook} />
              </article>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
