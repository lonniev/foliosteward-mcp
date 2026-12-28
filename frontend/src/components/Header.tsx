import { NavLink } from "react-router-dom";
import { Coins, Moon, Sun } from "lucide-react";
import { formatSats } from "@tollbooth-dpyc/web";
import { ThemeToggle, useAppShell, useBalance } from "@tollbooth-dpyc/web/react";
import { SAMPLE_BALANCE_SATS } from "../data/sample.ts";
import { OfficeSelector } from "../office.tsx";

const LINKS = [
  { to: "/", label: "Principal" },
  { to: "/steward", label: "Steward" },
  { to: "/rolodex", label: "Rolodex" },
  { to: "/decisions", label: "Decisions" },
  { to: "/harness", label: "Harness" },
  { to: "/tollbooth", label: "Tollbooth" },
];

export default function Header() {
  const { session, statusState } = useAppShell();
  const { sats } = useBalance();
  const preview = statusState !== "ready";

  return (
    <header className="site-header">
      <div className="header-inner">
        <NavLink to="/" className="brand">
          <span className="brand-mark" aria-hidden />
          FolioSteward
        </NavLink>
        <nav className="nav-row" aria-label="Main">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === "/"}
              className={({ isActive }) => (isActive ? "chip chip-on" : "chip")}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="header-end">
          <OfficeSelector />
          <NavLink to="/tollbooth" className="chip tollbooth-chip" aria-label="Tollbooth status">
            <Coins size={14} aria-hidden />
            <span className="num">
              {session.signedIn && sats != null ? `${formatSats(sats)} sats` : preview ? `${formatSats(SAMPLE_BALANCE_SATS)} sats` : "Tollbooth"}
            </span>
          </NavLink>
          <ThemeToggle
            themes={["light", "dark"]}
            fallback="light"
            labels={{
              light: (
                <>
                  <Sun size={14} aria-hidden /> Light
                </>
              ),
              dark: (
                <>
                  <Moon size={14} aria-hidden /> Dark
                </>
              ),
            }}
            classNames={{ root: "theme-toggle", chip: "chip", active: "chip chip-on" }}
          />
        </div>
      </div>
    </header>
  );
}
