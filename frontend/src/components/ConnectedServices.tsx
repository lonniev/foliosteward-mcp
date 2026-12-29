import { useEffect, useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { getOfficeServices, saveOfficeServices, type OfficeServices } from "../lib/mcp.ts";
import { canManageMembers, useOffice } from "../office.tsx";

const SERVICES = [
  {
    key: "goodearth_service",
    name: "GoodEarth",
    mark: "🌱",
    tip: "The GoodEarth service that holds this office's plots and parcel outlines. Enter its NIP-05 alias, or its npub.",
    placeholder: "goodearth@tollbooth-dpyc.org",
  },
  {
    key: "homedata_agent",
    name: "HomeData",
    mark: "🏡",
    tip: "The HomeData agent that publishes this office's home snapshots. Enter its NIP-05 alias, or its npub.",
    placeholder: "home-data-agent@tollbooth-dpyc.org",
  },
] as const;

type ServiceKey = (typeof SERVICES)[number]["key"];

const ALIAS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const NPUB = /^npub1[02-9ac-hj-np-z]{58}$/;

export function serviceIdentityProblem(value: string): string {
  const text = value.trim();
  if (!text || ALIAS.test(text) || NPUB.test(text)) return "";
  return "Use a NIP-05 alias like name@domain, or an npub.";
}

function linksOf(services: OfficeServices | null): Record<ServiceKey, string> {
  return {
    goodearth_service: services?.goodearth_service ?? "",
    homedata_agent: services?.homedata_agent ?? "",
  };
}

/** Per-office links to the GoodEarth and HomeData services, for the principal or steward. */
export function ConnectedServices() {
  const { scope, crossOffice, officeRole, officeName } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const manage = canManageMembers(officeId ? officeRole(officeId) : "");
  const [saved, setSaved] = useState<OfficeServices | null>(null);
  const [draft, setDraft] = useState<Record<ServiceKey, string>>(linksOf(null));
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  useEffect(() => {
    setNote("");
    setProblem("");
    if (!officeId || !manage) {
      setSaved(null);
      setDraft(linksOf(null));
      return;
    }
    let cancelled = false;
    setLoading(true);
    getOfficeServices(officeId)
      .then((answer) => {
        if (cancelled) return;
        setSaved(answer.services);
        setDraft(linksOf(answer.services));
      })
      .catch((err: unknown) => {
        if (!cancelled) setProblem(err instanceof Error ? err.message : "The connected services could not be read.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [officeId, manage]);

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

  const dirty = SERVICES.some((service) => draft[service.key].trim() !== (saved?.[service.key] ?? ""));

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
      ) : (
        <>
          <div className="two">
            {SERVICES.map((service) => {
              const linked = Boolean(saved?.[service.key]);
              return (
                <article key={service.key} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
                  <div className="meta-row">
                    <strong>
                      <span aria-hidden="true">{service.mark}</span> {service.name}
                      <InfoTip label={`About the ${service.name} link`} text={service.tip} />
                    </strong>
                    <span className="badge">{loading ? "…" : linked ? "Linked" : "Not linked"}</span>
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
                </article>
              );
            })}
          </div>
          <div className="nav-row" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy || loading || !dirty}>
              Save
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
