import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BookOpen, ChartColumn, DoorOpen, Landmark, Scale, ScrollText, Users, Vault, type LucideIcon } from "lucide-react";
import {
  ProfileSettings,
  SiteNav,
  matchesPath,
  useAppShell,
  useT,
  type SiteNavClassNames,
} from "@tollbooth-dpyc/web/react";
import { OfficeSelector, useOffice } from "../office.tsx";
import { LensToggle } from "../lens.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { isFolioPath } from "../lib/folioSections.ts";

const navIcon = (Icon: LucideIcon) => <Icon size={16} strokeWidth={1.5} />;

const HARNESS = { href: "/harness", label: "Harness", icon: navIcon(ScrollText) };

/** What someone who has not signed in can open. */
const GUEST_PAGES = [
  { href: "/", words: "welcome.title", icon: navIcon(DoorOpen), end: true },
  { ...HARNESS, words: "link.harness" },
];

const PAGES = [
  { href: "/", label: "Folio", icon: navIcon(BookOpen), end: true },
  { href: "/people", label: "People", icon: navIcon(Users) },
  { href: "/decisions", label: "Decisions", icon: navIcon(Scale) },
  { href: "/reporting", label: "Reporting", icon: navIcon(ChartColumn) },
  { href: "/vault", label: "Vault", icon: navIcon(Vault) },
  { href: "/sources", label: "Sources", icon: navIcon(Landmark) },
  HARNESS,
];

const NAV_CLASSES: SiteNavClassNames = {
  root: "header-inner site-nav",
  nav: "site-nav-pages",
  list: "nav-row",
  item: "chip",
  active: "chip chip-on",
  icon: "nav-icon",
  toggle: "chip",
  menu: "site-menu left-0",
  menuItem: "site-menu-item",
  menuItemActive: "site-menu-item chip-on",
  end: "header-end",
  account: "profile-menu",
  accountButton: "profile-avatar",
  accountMenu: "site-menu right-0 profile-menu-panel",
  accountHeader: "profile-menu-head",
  accountHeading: "kicker",
  accountNpub: "mono profile-npub",
  accountLink: "site-menu-item",
  accountSettings: "profile-menu-settings",
  signOut: "site-menu-item profile-signout",
};

const SETTINGS = (
  <ProfileSettings
    fallback="system"
    classNames={{
      root: "profile-settings",
      heading: "kicker",
      row: "profile-setting",
      theme: { root: "theme-toggle theme-toggle-compact", chip: "chip", active: "chip chip-on" },
      textSize: { root: "text-size-toggle", chip: "chip", active: "chip chip-on" },
      units: { root: "units-toggle", chip: "chip", active: "chip chip-on" },
    }}
  />
);

function usePhoneNav() {
  const [phone, setPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setPhone(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return phone;
}

function Brand({ to }: { to: string }) {
  return (
    <Link to={to} className="brand">
      <span className="brand-mark" aria-hidden />
      FolioSteward
    </Link>
  );
}

function RetryFailedOffices() {
  const { pathname } = useLocation();
  const { officesFailed, retryOffices } = useOffice();
  const failedRef = useRef(officesFailed);
  failedRef.current = officesFailed;
  const seenPath = useRef(pathname);
  useEffect(() => {
    if (seenPath.current === pathname) return;
    seenPath.current = pathname;
    if (failedRef.current) retryOffices();
  }, [pathname, retryOffices]);
  return null;
}

export default function Header() {
  const { session } = useAppShell();
  const { pathname } = useLocation();
  const phone = usePhoneNav();
  const t = useT(FOLIO_NS);

  if (!session.signedIn) {
    return (
      <header className="site-header">
        <SiteNav
          brand={<Brand to="/" />}
          items={GUEST_PAGES.map(({ words, ...page }) => ({ ...page, label: t(words) }))}
          isActive={(href, item) => (href === "/" ? isFolioPath(pathname) : matchesPath(pathname, href, item.end))}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          account={{
            label: t("link.profile"),
            links: [{ href: "/signin", label: t("welcome.signIn") }],
            settings: SETTINGS,
          }}
          collapse="(max-width: 767px)"
          classNames={NAV_CLASSES}
        />
      </header>
    );
  }

  return (
    <header className="site-header">
      <RetryFailedOffices />
      <SiteNav
        brand={<Brand to="/" />}
        items={[...PAGES]}
        isActive={(href, item) => (href === "/" ? isFolioPath(pathname) : matchesPath(pathname, href, item.end))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        trailing={
          phone ? undefined : (
            <div className="header-trailing">
              <OfficeSelector />
              <LensToggle />
            </div>
          )
        }
        account={{
          npub: session.npub,
          label: "Profile",
          links: [
            { href: "/profile", label: "Profile" },
            { href: "/integrations", label: "Integrations" },
            { href: "/tollbooth", label: "Tollbooth" },
          ],
          settings: SETTINGS,
          onSignOut: session.signOut,
          signOutLabel: "Sign out",
        }}
        collapse="(max-width: 1359px)"
        classNames={NAV_CLASSES}
      />
      {phone ? (
        <div className="header-tools">
          <OfficeSelector />
          <LensToggle />
        </div>
      ) : null}
    </header>
  );
}
