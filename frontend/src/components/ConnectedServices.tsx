import { useEffect, useRef, useState } from "react";
import { tourTarget } from "@tollbooth-dpyc/web/react";
import {
  checkOfficeServices,
  folioFailureMessage,
  getOfficeServices,
  saveOfficeServices,
  type OfficeServices,
  type ServiceCheck,
  type ServicesCheck,
} from "../lib/mcp.ts";
import { seenAt } from "../lib/places.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { LoadingQuotes } from "./LoadingQuotes.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { ActionButton } from "./ActionButton.tsx";

const SERVICES = [
  {
    key: "goodearth_service",
    peer: "goodearth",
    name: "GoodEarth",
    mark: "🌱",
    gives: "Parcels, soil, terrain and forecasts for your properties.",
    usual: "The public GoodEarth",
    change: "Use a different one",
    restore: "Use the public GoodEarth",
    tip: "Only for an office that runs its own GoodEarth.",
  },
  {
    key: "homedata_agent",
    peer: "homedata",
    name: "HomeData",
    mark: "🏡",
    gives: "Sensors, devices and alerts for your homes.",
    usual: "The home linked on each property",
    change: "Add an office agent",
    restore: "Remove the office agent",
    tip: "Only for an office whose own HomeData agent reports on its homes.",
  },
] as const;

type ServiceKey = (typeof SERVICES)[number]["key"];
type Tone = "ok" | "warn" | "bad" | "off";

/** One service's light: green when it answers and you are connected, amber when you still need to connect. */
export function serviceLight(name: string, check: ServiceCheck | undefined): { tone: Tone; text: string } {
  if (!check) return { tone: "off", text: "Not checked" };
  if (check.mismatch) return { tone: "bad", text: check.error || "HomeData agent key doesn't match its NIP-05" };
  if (!check.linked && name === "HomeData") return { tone: "off", text: "Not linked" };
  if (!check.ok) return { tone: "bad", text: check.error || `${name} is not answering` };
  if (name === "HomeData" && (check.homes || 0) > 0 && !check.link) {
    return { tone: check.connected ? "ok" : "warn", text: `${check.homes} home${check.homes === 1 ? "" : "s"} linked${check.connected ? " · connected" : " · connect your npub"}` };
  }
  const where = check.linked ? "" : "Public GoodEarth · ";
  if (check.presence && check.presence.state !== "live") {
    return { tone: "warn", text: `Agent ${check.presence.state}${check.connected ? "" : " · connect to read sensors"}` };
  }
  if (!check.connected) return { tone: "warn", text: `${where}Answering · connect your npub` };
  return { tone: "ok", text: `${where}${check.presence ? "Live" : "Answering"} · connected` };
}

const ALIAS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const NPUB = /^npub1[02-9ac-hj-np-z]{58}$/;

export function serviceIdentityProblem(value: string): string {
  const text = value.trim();
  if (!text || ALIAS.test(text) || NPUB.test(text)) return "";
  return "Use a NIP-05 alias like name@domain, or an npub.";
}

function short(npub: string): string {
  return npub.length > 24 ? `${npub.slice(0, 12)}…${npub.slice(-6)}` : npub;
}

/** What GoodEarth and HomeData tell an office about its assets, and which of each it uses. */
export function ConnectedServices() {
  const { scope, crossOffice, officeRole } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const manage = canManageMembers(officeId ? officeRole(officeId) : "");
  const [saved, setSaved] = useState<OfficeServices | null>(null);
  const [changing, setChanging] = useState<{ key: ServiceKey; text: string } | null>(null);
  const [check, setCheck] = useState<ServicesCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  // An answer for the office just left is dropped.
  const current = useRef(officeId);
  current.current = officeId;

  async function recheck() {
    setCheck(null);
    setProblem("");
    setChecking(true);
    try {
      const answer = await checkOfficeServices(officeId);
      if (current.current === officeId) setCheck(answer);
    } catch (err) {
      if (current.current === officeId) setProblem(folioFailureMessage(err, "The services could not be checked."));
    } finally {
      if (current.current === officeId) setChecking(false);
    }
  }

  function load() {
    setProblem("");
    getOfficeServices(officeId)
      .then((answer) => { if (current.current === officeId) setSaved(answer.services); })
      .catch((err: unknown) => { if (current.current === officeId) setProblem(folioFailureMessage(err, "The services could not be read.")); });
  }

  useEffect(() => {
    setSaved(null);
    setChanging(null);
    setCheck(null);
    setChecking(false);
    setNote("");
    setProblem("");
    if (officeId && manage) load();
  }, [officeId, manage]);

  async function save(key: ServiceKey, text: string) {
    const issue = serviceIdentityProblem(text);
    setNote("");
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    try {
      const answer = await saveOfficeServices(officeId, { [key]: text.trim() });
      if (current.current !== officeId) return;
      setSaved(answer.services);
      setChanging(null);
      setCheck(null);
      setNote("Saved.");
    } catch (err) {
      setProblem(folioFailureMessage(err, "The service could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  useFolioTour("integrations", Boolean(officeId && manage && saved));

  if (!officeId) return <p className="muted">Choose one family office to see its integrations.</p>;
  if (!manage) return <p className="muted">The principal or steward looks after this office's integrations.</p>;
  if (!saved) {
    return problem ? (
      <div className="nav-row">
        <p role="alert" style={{ margin: 0 }}>{problem}</p>
        <button type="button" className="chip" onClick={load}>Retry</button>
      </div>
    ) : <LoadingQuotes heading="Reading the integrations…" />;
  }

  return (
    <section className="office-services stack" aria-label="Services for your assets" {...tourTarget("integrations.services")}>
      <div className="two">
        {SERVICES.map((service) => {
          const status = check?.[service.peer];
          const light = status ? serviceLight(service.name, status) : null;
          const own = saved[service.key];
          const open = changing?.key === service.key ? changing : null;
          const field = `service-${service.key}`;
          return (
            <article key={service.key} className="card" aria-labelledby={`${field}-name`}>
              <div className="meta-row">
                <h2 id={`${field}-name`} className="display"><span aria-hidden="true">{service.mark}</span> {service.name}</h2>
                {light ? (
                  <span className={`badge service-light service-${light.tone}`}>
                    <span className="home-light" aria-hidden="true" />
                    {light.text}
                  </span>
                ) : null}
              </div>
              <p>{service.gives}</p>
              {open ? (
                <form onSubmit={(event) => { event.preventDefault(); void save(service.key, open.text); }}>
                  <label htmlFor={field}>Its NIP-05 alias or npub</label>
                  <input
                    id={field}
                    className="field mono"
                    autoFocus
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={open.text}
                    aria-describedby={`${field}-tip`}
                    onChange={(event) => setChanging({ key: service.key, text: event.target.value })}
                  />
                  <p id={`${field}-tip`} className="muted">{service.tip}</p>
                  {problem ? <p role="alert">{problem}</p> : null}
                  <div className="nav-row">
                    <ActionButton action="save" accent type="submit" disabled={busy || !open.text.trim() || open.text.trim() === own}>Save</ActionButton>
                    <button type="button" className="chip" disabled={busy} onClick={() => { setChanging(null); setProblem(""); }}>Cancel</button>
                    {own ? <button type="button" className="chip" disabled={busy} onClick={() => void save(service.key, "")}>{service.restore}</button> : null}
                  </div>
                </form>
              ) : (
                <div className="service-in-use">
                  <p><span className="muted">In use</span><br /><span>{own || service.usual}</span></p>
                  <button type="button" className="chip" aria-label={`${own ? "Change" : service.change}, ${service.name}`} onClick={() => { setNote(""); setProblem(""); setChanging({ key: service.key, text: own }); }}>
                    {own ? "Change" : service.change}
                  </button>
                </div>
              )}
              {status?.npub || status?.endpoint ? (
                <p className="muted service-detail">
                  {[status.npub && short(status.npub), status.endpoint && new URL(status.endpoint).host].filter(Boolean).map((part) => (
                    <span key={String(part)} className="mono service-part">
                      {part}
                    </span>
                  ))}
                  {status.presence?.last_seen ? <span>Last seen {seenAt(status.presence.last_seen)}</span> : null}
                </p>
              ) : null}
              {status && !status.connected && (service.peer === "homedata" || status.ok) ? (
                <PeerConnect peer={service.peer} officeId={service.peer === "goodearth" ? officeId : ""} onConnected={() => void recheck()} />
              ) : null}
            </article>
          );
        })}
      </div>
      <div className="nav-row">
        <button type="button" className="chip" onClick={() => void recheck()} disabled={checking}>
          {checking ? "Checking…" : "Check connections"}
        </button>
        {note ? <span className="muted" role="status">{note}</span> : null}
      </div>
      {problem && !changing ? <p role="alert">{problem}</p> : null}
    </section>
  );
}
