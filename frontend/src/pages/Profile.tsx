import type { ReactNode } from "react";
import { languageLocale } from "@tollbooth-dpyc/web";
import {
  AccountPage,
  GrantsPanel,
  LanguageChooser,
  PeersPanel,
  SessionKeyClaim,
  TextSizeToggle,
  ThemeToggle,
  TimezonePicker,
  useAppShell,
  useT,
} from "@tollbooth-dpyc/web/react";
import { Colophon } from "../components/Colophon.tsx";
import { TutorialSwitch } from "../components/TutorialSwitch.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { ESTATE_SCENES } from "../lib/estateScenes.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";

const CHIPS = { root: "nav-row", chip: "chip", active: "chip chip-on" };

/** "foliosteward_list_family_offices" as a person would say it: "List family offices". */
export function toolName(tool: string): string {
  const words = tool.replace(/^foliosteward_/, "").replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Preference({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="preference">
      <h3>{label}</h3>
      {children}
    </div>
  );
}

function Appearance() {
  const t = useT();
  return (
    <section className="account-panel">
      <h2 className="display">{t("account.appearanceHeading")}</h2>
      <Preference label={t("theme.label")}>
        <ThemeToggle themes={["light", "dark"]} fallback="system" classNames={CHIPS} />
      </Preference>
      <Preference label={t("textSize.label")}>
        <TextSizeToggle classNames={CHIPS} />
      </Preference>
    </section>
  );
}

function LanguageAndTime() {
  const t = useT();
  const folio = useT(FOLIO_NS);
  return (
    <section className="account-panel">
      <h2 className="display">{folio("profile.languageAndTime")}</h2>
      <Preference label={t("language.label")}>
        <LanguageChooser />
      </Preference>
      <Preference label={t("timezone.label")}>
        <TimezonePicker classNames={{ select: "field" }} />
      </Preference>
    </section>
  );
}

export default function Profile() {
  const { session } = useAppShell();
  const t = useT();
  useFolioTour("account");
  return (
    <div className="page account-page">
      <header className="account-masthead">
        <h1 className="display">{t("account.heading")}</h1>
        <img src={ESTATE_SCENES.manor} alt="" />
      </header>
      <AccountPage
        npub={session.npub}
        heading={null}
        theme={false}
        timezone={false}
        build={false}
        sessionKey={false}
        peers={false}
        grants={false}
        usage={{
          renderRow: ({ tool, calls, sats }) => (
            <>
              <span title={tool}>{toolName(tool)}</span>
              <span>{t("usage.calls", { count: calls, n: calls.toLocaleString(languageLocale()) })}</span>
              <span>{t("usage.sats", { n: sats.toLocaleString(languageLocale()) })}</span>
            </>
          ),
          classNames: {
            root: "account-panel",
            header: "meta-row",
            heading: "display",
            chip: "chip",
            figures: "account-figures",
            value: "display",
            label: "account-label",
            subheading: "account-label",
            list: "account-tools",
            loading: "muted",
            error: "muted",
            empty: "muted",
          },
        }}
        panels={{
          // In this order the two columns come out even, with or without a session key to claim.
          you: [
            <Appearance key="appearance" />,
            <LanguageAndTime key="language" />,
            <SessionKeyClaim key={`key-${session.npub}`} npub={session.npub} />,
            <TutorialSwitch key="tutorial" />,
          ],
          money: <PeersPanel key={session.npub} npub={session.npub} sponsorsListedInGrants />,
        }}
        onSignOut={session.signOut}
        signOutLabel="Sign out"
        classNames={{
          root: "account",
          group: "account-group",
          groupSummary: "account-group-title display",
          actions: "account-signout",
          signOut: "chip",
        }}
      />
      {/* The list grows with every agent signed in, so it has the width of the page. */}
      <GrantsPanel key={session.npub} npub={session.npub} onSignOut={session.signOut} />
      <Colophon />
    </div>
  );
}
