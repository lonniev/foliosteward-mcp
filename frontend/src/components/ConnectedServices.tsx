import { useEffect, useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import {
  checkOfficeServices,
  getOfficeServices,
  listProperties,
  saveOfficeServices,
  type LiveProperty,
  type OfficeServices,
  type ServiceCheck,
  type ServicesCheck,
} from "../lib/mcp.ts";
import { seenAt } from "../lib/places.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { FolioGhost, LoadAction } from "./FolioGhost.tsx";

const SERVICES = [
  {
    key: "goodearth_service",
    peer: "goodearth",
    name: "GoodEarth",
    mark: "🌱",
    tip: "The GoodEarth operator that looks up parcels, places properties on the map, and holds this office's plots. Enter its NIP-05 alias, or its npub. Leave it blank to use the public GoodEarth.",
    placeholder: "goodearth@tollbooth-dpyc.org",
  },
  {
    key: "homedata_agent",
    peer: "homedata",
    name: "HomeData",
    mark: "🏡",
    tip: "The HomeData agent that publishes this office's home snapshots. Enter its NIP-05 alias, or its npub. Its property lights up while the agent is publishing.",
    placeholder: "home-data-agent@tollbooth-dpyc.org",
  },
] as const;

type ServiceKey = (typeof SERVICES)[number]["key"];
type Draft = Record<ServiceKey | "homedata_property_id", string>;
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

function linksOf(services: OfficeServices | null): Draft {
  return {
    goodearth_service: services?.goodearth_service ?? "",
    homedata_agent: services?.homedata_agent ?? "",
    homedata_property_id: services?.homedata_property_id ?? "",
  };
}

function short(npub: string): string {
  return npub.length > 24 ? `${npub.slice(0, 12)}…${npub.slice(-6)}` : npub;
}

/** Per-office links to the GoodEarth and HomeData services, for the principal or steward. */
export function ConnectedServices({ properties: knownProperties }: { properties?: LiveProperty[] } = {}) {
  const { scope, crossOffice, officeRole, officeName } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const manage = canManageMembers(officeId ? officeRole(officeId) : "");
  const [saved, setSaved] = useState<OfficeServices | null>(null);
  const [draft, setDraft] = useState<Draft>(linksOf(null));
  const [check, setCheck] = useState<ServicesCheck | null>(null);
  const [properties, setProperties] = useState<LiveProperty[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  function recheck() {
    setCheck(null);
    checkOfficeServices(officeId)
      .then(setCheck)
      .catch((err: unknown) => setProblem(err instanceof Error ? err.message : "The connected services could not be checked."));
  }

  const [servicesAsked, setServicesAsked] = useState(false);

  function loadServices() {
    if (!officeId || !manage) return;
    setServicesAsked(true);
    setNote("");
    setProblem("");
    setCheck(null);
    setLoading(true);
    if (!knownProperties) {
      listProperties(officeId)
        .then((answer) => setProperties(answer.rows))
        .catch(() => undefined);
    }
    getOfficeServices(officeId)
      .then((answer) => {
        setSaved(answer.services);
        setDraft(linksOf(answer.services));
      })
      .catch((err: unknown) => {
        setProblem(err instanceof Error ? err.message : "The connected services could not be read.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setNote("");
    setProblem("");
    setCheck(null);
    setServicesAsked(false);
    setSaved(null);
    setDraft(linksOf(null));
    if (!officeId || !manage) setProperties([]);
  }, [officeId, manage]);

  useEffect(() => {
    if (knownProperties) setProperties(knownProperties);
  }, [knownProperties]);

  async function save() {
    setNote("");
    setProblem("");
    for (const service of SERVICES) {
      const issue = serviceIdentityProblem(draft[service.key]);
      if (issue) {
        setProblem(`${service.name}: ${issue}`);
        return;
      }
    }
    setBusy(true);
    try {
      const answer = await saveOfficeServices(officeId, {
        goodearth_service: draft.goodearth_service.trim(),
        homedata_agent: draft.homedata_agent.trim(),
        homedata_property_id: draft.homedata_property_id,
      });
      setSaved(answer.services);
      setDraft(linksOf(answer.services));
      setNote("Connected services saved.");
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The connected services could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const dirty = (Object.keys(draft) as (keyof Draft)[]).some((key) => draft[key].trim() !== (saved?.[key] ?? ""));

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="connected-services-heading">
      <h2 id="connected-services-heading" className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        Connected services
        <InfoTip label="About connected services" text="Link this family office to the GoodEarth and HomeData services it uses. A NIP-05 alias is easiest to remember." />
      </h2>
      {!officeId ? (
        <p className="muted">Choose one family office to see its connected services.</p>
      ) : !manage ? (
        <p className="muted">The principal or steward links this office's services.</p>
      ) : !servicesAsked ? (
        <FolioGhost lens="steward" banner={<LoadAction label="Load services" onClick={loadServices} />} />
      ) : (
        <>
          <div className="two">
            {SERVICES.map((service) => {
              const status = check?.[service.peer];
              const light = loading ? { tone: "off" as Tone, text: "…" } : serviceLight(service.name, status);
              return (
                <article key={service.key} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
                  <div className="meta-row">
                    <strong>
                      <span aria-hidden="true">{service.mark}</span> {service.name}
                      <InfoTip label={`About the ${service.name} link`} text={service.tip} />
                    </strong>
                    <span className={`badge service-light service-${light.tone}`}>
                      <span className="home-light" aria-hidden="true" />
                      {light.text}
                    </span>
                  </div>
                  <div className="kicker" style={{ marginTop: "0.4rem", display: "flex", alignItems: "center" }}>
                    <label htmlFor={`service-${service.key}`}>NIP-05 or npub</label>
                  </div>
                  <input
                    id={`service-${service.key}`}
                    className="field mono"
                    value={draft[service.key]}
                    placeholder="name@domain or npub1…"
                    disabled={loading}
                    onChange={(e) => setDraft((current) => ({ ...current, [service.key]: e.target.value }))}
                  />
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
                  {service.peer === "homedata" ? (
                    <>
                      <div className="kicker" style={{ marginTop: "0.4rem" }}>
                        <label htmlFor="service-homedata-property">Shows on</label>
                      </div>
                      <select
                        id="service-homedata-property"
                        className="field"
                        value={draft.homedata_property_id}
                        disabled={loading}
                        onChange={(e) => setDraft((current) => ({ ...current, homedata_property_id: e.target.value }))}
                      >
                        <option value="">Every property</option>
                        {properties.map((prop) => (
                          <option key={prop.id} value={prop.id}>
                            {prop.name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : null}
                  {(service.peer === "homedata" ? Boolean(status && !status.connected) : Boolean(status?.ok && !status.connected)) ? (
                    <PeerConnect peer={service.peer} officeId={service.peer === "goodearth" ? officeId : ""} onConnected={recheck} />
                  ) : null}
                </article>
              );
            })}
          </div>
          <div className="nav-row" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy || loading || !dirty}>
              Save
            </button>
            <button type="button" className="chip" onClick={loadServices} disabled={loading}>
              Load services
            </button>
            <button type="button" className="chip" onClick={recheck} disabled={loading || !servicesAsked}>
              Check services
            </button>
            <span className="muted">{officeName(officeId)}</span>
          </div>
        </>
      )}
      {note ? <p className="muted" role="status">{note}</p> : null}
      {problem ? <p role="alert">{problem}</p> : null}
    </section>
  );
}
