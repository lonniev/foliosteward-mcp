import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { avatarFor } from "@tollbooth-dpyc/web";
import {
  Avatar,
  SiteNav,
  matchesPath,
  useAppShell,
  type SiteNavClassNames,
} from "@tollbooth-dpyc/web/react";
import { OfficeSelector } from "../office.tsx";
import { ProfileSettings } from "./ProfileSettings.tsx";

const PAGES = [
  { href: "/", label: "Principal", end: true },
  { href: "/steward", label: "Steward" },
  { href: "/rolodex", label: "Rolodex" },
  { href: "/decisions", label: "Decisions" },
  { href: "/reporting", label: "Reporting" },
  { href: "/deadlines", label: "Deadlines" },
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
};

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

function ProfileMenu({
  npub,
  links,
  signOut,
}: {
  npub?: string;
  links: { href: string; label: string }[];
  signOut?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="profile-menu" ref={rootRef}>
      <button
        type="button"
        className="profile-avatar"
        aria-label="Profile"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar value={npub ? avatarFor(npub) : undefined} size={32} />
      </button>
      {open ? (
        <div id={menuId} className="site-menu right-0 profile-menu-panel" role="menu">
          {npub ? (
            <div className="profile-menu-head">
              <div className="kicker">Profile</div>
              <div className="mono profile-npub">{npub}</div>
            </div>
          ) : null}
          {links.map((link) => (
            <Link key={link.href} to={link.href} className="site-menu-item" role="menuitem" onClick={() => setOpen(false)}>
              {link.label}
            </Link>
          ))}
          <ProfileSettings />
          {signOut ? (
            <button
              type="button"
              className="site-menu-item profile-signout"
              onClick={() => {
                setOpen(false);
                signOut();
              }}
            >
              Sign out
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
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
          isActive={(href, item) => matchesPath(pathname, href, item.end)}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          trailing={<ProfileMenu links={[{ href: "/signin", label: "Sign in" }]} />}
          collapse="(max-width: 767px)"
          classNames={NAV_CLASSES}
        />
      </header>
    );
  }

  return (
    <header className="site-header">
      <SiteNav
        brand={<Brand to="/" />}
        items={[...PAGES]}
        isActive={(href, item) => matchesPath(pathname, href, item.end)}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        trailing={
          phone ? undefined : (
            <>
              <OfficeSelector />
              <ProfileMenu
                npub={session.npub}
                links={[
                  { href: "/profile", label: "Profile" },
                  { href: "/tollbooth", label: "Tollbooth" },
                ]}
                signOut={session.signOut}
              />
            </>
          )
        }
        collapse="(max-width: 1319px)"
        classNames={NAV_CLASSES}
      />
      {phone ? (
        <div className="header-tools">
          <OfficeSelector />
          <ProfileMenu
            npub={session.npub}
            links={[
              { href: "/profile", label: "Profile" },
              { href: "/tollbooth", label: "Tollbooth" },
            ]}
            signOut={session.signOut}
          />
        </div>
      ) : null}
    </header>
  );
}
