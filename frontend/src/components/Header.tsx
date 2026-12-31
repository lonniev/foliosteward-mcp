import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ProfileSettings,
  SiteNav,
  matchesPath,
  useAppShell,
  type SiteNavClassNames,
} from "@tollbooth-dpyc/web/react";
import { OfficeSelector, useOffice } from "../office.tsx";
import { LensToggle } from "../lens.tsx";
import { isFolioPath } from "../lib/folioSections.ts";
import { UnitsToggle } from "./UnitsToggle.tsx";

const PAGES = [
  { href: "/", label: "Folio", end: true },
  { href: "/people", label: "People" },
  { href: "/decisions", label: "Decisions" },
  { href: "/reporting", label: "Reporting" },
  { href: "/vault", label: "Vault" },
  { href: "/sources", label: "Sources" },
  { href: "/harness", label: "Harness" },
  { href: "/tollbooth", label: "Tollbooth" },
] as const;

const NAV_CLASSES: SiteNavClassNames = {
  root: "header-inner site-nav",
  nav: "site-nav-pages",
  list: "nav-row",
  item: "chip",
  active: "chip chip-on",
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
  <div className="profile-settings">
    <ProfileSettings
      fallback="system"
      classNames={{
        root: "profile-settings",
        heading: "kicker",
        row: "profile-setting",
        theme: { root: "theme-toggle theme-toggle-compact", chip: "chip", active: "chip chip-on" },
        textSize: { root: "text-size-toggle", chip: "chip", active: "chip chip-on" },
      }}
    />
    <div className="profile-setting">
      <UnitsToggle />
    </div>
  </div>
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

  if (!session.signedIn) {
    return (
      <header className="site-header">
        <SiteNav
          brand={<Brand to="/" />}
          items={[{ href: "/", label: "Welcome", end: true }]}
          isActive={(href, item) => (href === "/" ? isFolioPath(pathname) : matchesPath(pathname, href, item.end))}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          account={{
            label: "Profile",
            links: [{ href: "/signin", label: "Sign in" }],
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
            { href: "/tollbooth", label: "Tollbooth" },
          ],
          settings: SETTINGS,
          onSignOut: session.signOut,
          signOutLabel: "Sign out",
        }}
        collapse="(max-width: 1319px)"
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
