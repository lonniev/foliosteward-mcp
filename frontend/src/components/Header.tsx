import { NavLink } from "react-router-dom";
import { Coins, Moon, Sun } from "lucide-react";
import { ThemeToggle, useAppShell, useBalance } from "@tollbooth-dpyc/web/react";

const LINKS = [
  { to: "/", label: "Principal" },
  { to: "/steward", label: "Steward" },
  { to: "/rolodex", label: "Rolodex" },
  { to: "/harness", label: "Harness" },
  { to: "/overview", label: "Overview" },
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
          <NavLink to="/overview" className="chip tollbooth-chip" aria-label="Tollbooth status">
            <Coins size={14} aria-hidden />
            <span className="num">{session.signedIn && sats != null ? `${sats} sats` : preview ? "Preview" : "Tollbooth"}</span>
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
