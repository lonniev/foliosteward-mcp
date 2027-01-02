import type { ReactNode } from "react";
import { buildFacts, formatDateTime } from "@tollbooth-dpyc/web";
import { useAppShell, useT, useTimezone } from "@tollbooth-dpyc/web/react";
import { FOLIO_NS } from "../i18n/register.ts";

const GITHUB = "https://github.com/lonniev";
const LICENCE = "https://www.apache.org/licenses/LICENSE-2.0";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Column({ title, facts }: { title: string; facts: [label: string, value: ReactNode][] }) {
  return (
    <div>
      <h3 className="display">{title}</h3>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What is running and under what terms, set like the masthead page of a magazine. */
export function Colophon() {
  const { status } = useAppShell();
  const t = useT();
  const folio = useT(FOLIO_NS);
  const [, zone] = useTimezone();
  const server = buildFacts(status);
  const unknown = folio("profile.notReported");
  const commit = server.commit && server.commitHref ? <Out href={server.commitHref}>{server.commit}</Out> : server.commit;

  return (
    <details open className="account-group" data-account-group="about">
      <summary className="account-group-title display">{t("account.group.about")}</summary>
      <div className="colophon">
        <div className="colophon-columns">
          <Column
            title={t("build.frontend")}
            facts={[
              [t("build.version"), `${__APP_VERSION__} · ${__BUILD_COMMIT__}`],
              [t("build.builtAt"), formatDateTime(__BUILD_TIME__, zone, { dateStyle: "long", timeStyle: "short" })],
              [t("build.source"), <Out href={`${GITHUB}/foliosteward-mcp`}>foliosteward-mcp</Out>],
            ]}
          />
          <Column
            title={t("build.mcpServer")}
            facts={[
              [t("build.version"), server.version ?? unknown],
              [t("build.commit"), commit ?? unknown],
              ["tollbooth-dpyc", server.sdkVersion ?? unknown],
            ]}
          />
          <Column
            title="Tollbooth-DPYC™"
            facts={[
              [t("build.marketing"), <Out href="https://tollbooth-dpyc.com">tollbooth-dpyc.com</Out>],
              [t("build.community"), <Out href={`${GITHUB}/dpyc-community`}>dpyc-community</Out>],
              [t("build.wheelSource"), <Out href={`${GITHUB}/tollbooth-dpyc`}>tollbooth-dpyc</Out>],
            ]}
          />
        </div>
        <footer className="colophon-imprint">
          <p className="display">DPYC™ · Tollbooth DPYC™ · Don't Pester Your Customer™</p>
          <p>
            <span>
              {t("build.license")}: <Out href={LICENCE}>Apache 2.0</Out>
            </span>
            <span>
              <Out href={`${GITHUB}/dpyc-community/tree/main/docs/patent`}>{t("build.patentPending")}</Out>
            </span>
          </p>
        </footer>
      </div>
    </details>
  );
}
