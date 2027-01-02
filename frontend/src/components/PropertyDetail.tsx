import { useState, type ReactNode } from "react";
import { Coins, ExternalLink, FolderOpen, Hammer, House, ListChecks, MapPin, Mountain, PiggyBank, ScrollText, Users, type LucideIcon } from "lucide-react";
import { formatArea, formatTemperature } from "@tollbooth-dpyc/web";
import { TableShell, useAppShell, useUnits } from "@tollbooth-dpyc/web/react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { parseBoundary } from "../lib/boundary.ts";
import { GOODEARTH_ACCOUNT_URL, goodEarthPlotUrl } from "../lib/goodearth.ts";
import {
  FolioError,
  budgetSummary,
  folioFaultCopy,
  folioRecordRef,
  folioSubjectRef,
  humanError,
  listValuations,
  locateProperty,
  propertySite,
  propertyWeather,
  residenceStatus,
  savedPropertyFromLive,
} from "../lib/mcp.ts";
import { usd, usdExact } from "../lib/money.ts";
import { personText } from "../lib/personName.ts";
import { locatedLabel, placeText, polygonRings } from "../lib/places.ts";
import { siteGap, siteSummary } from "../lib/siteFacts.ts";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { formatTag, tagsFromRecord } from "../lib/tags.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { markFolioChanged } from "../lib/folioQuery.ts";
import { almanacOf } from "../lib/weatherBoard.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";
import { useLens, type FolioLens } from "../lens.tsx";
import { AssetTasks, AssetTasksBand } from "./AssetTasks.tsx";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { CommissionsPanel } from "./CommissionsPanel.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { Chiclet, GlanceRing, GlanceTile } from "./PropertyGlance.tsx";
import { PropertyHero } from "./PropertyHero.tsx";
import { PropertyPeople } from "./PropertyPeople.tsx";
import { PropertySite } from "./PropertySite.tsx";
import { PropertyWeather } from "./PropertyWeather.tsx";
import { ResidenceCard } from "./ResidenceCard.tsx";
import { SopsPanel } from "./SopsPanel.tsx";

function useDetailLens(): FolioLens {
  try {
    return useLens().lens;
  } catch {
    return "principal";
  }
}

type GlanceId = "valuation" | "weather" | "home" | "site";
type ShelfId = "people" | "files" | "sops" | "commissions" | "budgets" | "records";

/** What belongs to a property, in a person's words. The (i) on each says what is inside. */
const SHELVES: { id: ShelfId; label: string; tip: string; icon: LucideIcon }[] = [
  { id: "people", label: "People", tip: "Who owns or has a stake in this property, and who is coming to stay.", icon: Users },
  { id: "files", label: "Files", tip: "Deeds, policies, photographs and other documents kept in the Vault for this property.", icon: FolderOpen },
  { id: "sops", label: "SOPs", tip: "Standard Operating Procedures: how the recurring work at this property is done, and when each is next due.", icon: ListChecks },
  { id: "commissions", label: "Commissions", tip: "Work offered to outside specialists for this property, and how it stands.", icon: Hammer },
  { id: "budgets", label: "Budgets", tip: "What was set aside for this property this year, what has been spent, and what remains.", icon: PiggyBank },
  { id: "records", label: "Records", tip: "The parcel and deed numbers, the owner of record, the map position, and notes.", icon: ScrollText },
];

const TITLES: Record<GlanceId, string> = { valuation: "Value", weather: "Weather", home: "Home", site: "Land" };

/** Each label sits right beside its value, so the eye never crosses the page to match them. */
function Facts({ rows }: { rows: { label: string; value: ReactNode; kind?: "num" | "mono" }[] }) {
  return (
    <dl className="record-pairs">
      {rows.filter((row) => row.value != null && row.value !== "").map((row) => (
        <div key={row.label}><dt>{row.label}</dt><dd className={row.kind}>{row.value}</dd></div>
      ))}
    </dl>
  );
}

function PropertyValue({ row }: { row: SavedParcelProperty }) {
  const subjectRef = folioSubjectRef(row.officeId, "property", row.id);
  const load = useFolioLoad(true, `values:${subjectRef}`, () => listValuations(row.officeId, subjectRef));
  const income = row.monthly_income_usd;
  const cost = row.monthly_carrying_cost_usd;
  const money = (value: number | null | undefined) => (value != null ? usd(value) : null);
  return (
    <div className="stack">
      <Facts
        rows={[
          { label: "Estimate", value: money(row.estimated_value_usd), kind: "num" },
          { label: "Source", value: row.valuation_source },
          { label: "As of", value: row.valuation_as_of, kind: "num" },
          { label: "Assessed", value: money(row.assessed_total), kind: "num" },
          { label: "Land", value: money(row.assessed_land), kind: "num" },
          { label: "Improvements", value: money(row.assessed_improvements), kind: "num" },
          { label: "Grand List", value: row.assessed_year, kind: "num" },
          { label: "Income / mo", value: money(income), kind: "num" },
          { label: "Carrying cost / mo", value: money(cost), kind: "num" },
          { label: "Net / mo", value: income != null || cost != null ? usd((income ?? 0) - (cost ?? 0)) : null, kind: "num" },
        ]}
      />
      {load.failed ? <FolioNotice fault={load.fault} onRetry={load.retry} /> : null}
      {load.data?.rows.length ? (
        <section aria-label="Past values">
          <div className="kicker">Past values</div>
          <ul className="fact-list">
            {load.data.rows.map((value) => (
              <li key={value.id} className="meta-row">
                <span>{[value.as_of, value.source || value.kind.replaceAll("_", " ")].filter(Boolean).join(" · ")}</span>
                <span className="num">{usd(value.value_usd)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function PropertyBudget({ row }: { row: SavedParcelProperty }) {
  const subjectRef = folioSubjectRef(row.officeId, "property", row.id);
  const load = useFolioLoad(true, `budget:${subjectRef}`, () => budgetSummary(row.officeId, { subject_ref: subjectRef }));
  if (load.loading) return <p className="muted" aria-busy="true">Reading the budget…</p>;
  if (load.failed) return <FolioNotice fault={load.fault} onRetry={load.retry} />;
  if (!load.data?.rows.length) return <p className="muted">No budget on this property yet.</p>;
  const { budgeted, paid, remaining } = load.data.total;
  return (
    <Facts
      rows={[
        { label: "Budgeted", value: usdExact(budgeted), kind: "num" },
        { label: "Actual", value: usdExact(paid), kind: "num" },
        { label: "Remaining", value: usdExact(remaining), kind: "num" },
      ]}
    />
  );
}

function PropertyRecords({ row }: { row: SavedParcelProperty }) {
  return (
    <div className="stack">
      <Facts
        rows={[
          { label: "Address", value: placeText(row.address) },
          { label: "Town", value: [placeText(row.town), row.state].filter(Boolean).join(", ") },
          { label: "County", value: placeText(row.county) },
          { label: "Owner", value: personText(row.owner_name) },
          { label: "Parcel", value: row.parcel_id, kind: "mono" },
          { label: "Deed", value: row.deed_book && row.deed_page ? `${row.deed_book}/${row.deed_page}` : "", kind: "mono" },
          { label: "Map", value: row.location ? `${row.location.lat.toFixed(5)}, ${row.location.lon.toFixed(5)}` : "Not on the map yet", kind: row.location ? "mono" : undefined },
          { label: "Position", value: row.location ? locatedLabel(row.location) : "" },
          { label: "GoodEarth", value: row.goodearth_plot_id ? <a href={goodEarthPlotUrl(row.goodearth_plot_id)} target="_blank" rel="noopener noreferrer">Open the plot</a> : "" },
          { label: "Tags", value: tagsFromRecord(row, "property").map(formatTag).join(", ") },
        ]}
      />
      {row.notes ? (
        <section aria-label="Notes">
          <div className="kicker">Notes</div>
          <p className="property-source">{row.notes}</p>
        </section>
      ) : null}
    </div>
  );
}

function PropertyBoundary({ text }: { text: string }) {
  const boundary = parseBoundary(text);
  return (
    <section className="stack" aria-label="Boundary">
      <div className="kicker">Boundary</div>
      {boundary.courses.length ? (
        <TableShell classNames={TABLE_SHELL_COMPACT}>
          <thead>
            <tr>
              <th className="num">Course</th>
              <th>Bearing</th>
              <th className="num">Distance</th>
            </tr>
          </thead>
          <tbody>
            {boundary.courses.map((course) => (
              <tr key={course.course}>
                <td className="num">{course.course}</td>
                <td>{course.bearing}</td>
                <td className="num">{course.distance}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      ) : null}
      <details>
        <summary>Survey text</summary>
        <p className="property-source">{boundary.source}</p>
      </details>
    </section>
  );
}

export function PropertyDetail({
  row,
  canWrite,
  onChange,
}: {
  row: SavedParcelProperty;
  canWrite: boolean;
  onChange?: (row: SavedParcelProperty) => void;
}) {
  const lens = useDetailLens();
  const units = useUnits();
  const { session } = useAppShell();
  const live = session.signedIn;
  const [open, setOpen] = useState<GlanceId | ShelfId | "tasks" | "">("");
  const [locateNote, setLocateNote] = useState("");
  const [connect, setConnect] = useState(false);
  const [locating, setLocating] = useState(false);

  async function locate() {
    setLocating(true);
    setLocateNote("");
    setConnect(false);
    try {
      const answer = await locateProperty(row.id);
      const located = savedPropertyFromLive(answer.property);
      onChange?.({ ...located, geometry: located.geometry ?? row.geometry });
      setLocateNote(
        answer.status === "located"
          ? located.location ? locatedLabel(located.location) : ""
          : answer.message || "GoodEarth could not place this property.",
      );
    } catch (err) {
      if (err instanceof FolioError && err.code === "goodearth_connect") setConnect(true);
      else setLocateNote(err instanceof FolioError ? err.message : humanError(err));
    } finally {
      setLocating(false);
    }
  }

  const weatherLoad = useFolioLoad(live, `weather:${row.id}`, () => propertyWeather(row.id), "The weather could not be read.");
  const siteLoad = useFolioLoad(live, `site:${row.id}`, () => propertySite(row.id));
  const homeLoad = useFolioLoad(live, `home:${row.id}`, () => residenceStatus({ property_id: row.id }));
  // One notice speaks for every reading that ran out of credits.
  const unfunded = [weatherLoad, siteLoad, homeLoad].filter((load) => load.fault === "unfunded");

  /** Reads GoodEarth again, past the answer already held. */
  const rereadSite = () => void markFolioChanged("property_site").then(siteLoad.retry);

  const weather = weatherFacts(weatherLoad.data?.readings, units);
  const sky = weather.find((fact) => fact.key === "temperature") ?? weather[0];
  const today = almanacOf(siteLoad.data?.climate)?.conditions;
  const ahead = [
    today?.high_f != null ? `High ${formatTemperature(today.high_f, "F", units)}` : "",
    today?.low_f != null ? `low ${formatTemperature(today.low_f, "F", units)}` : "",
  ].filter(Boolean).join(", ");
  const site = siteLoad.data ? siteSummary(siteLoad.data) : [];
  const ground = site.find((fact) => fact.label === "Drainage") ?? site[0];
  const home = homeLoad.data;
  const counts = home?.summary;
  const value = row.estimated_value_usd ?? row.assessed_total;
  const split = row.assessed_land != null && row.assessed_improvements != null && row.assessed_land + row.assessed_improvements > 0
    ? row.assessed_land / (row.assessed_land + row.assessed_improvements)
    : null;
  const outlined = polygonRings(row.geometry).length > 0;

  /** What a figure says when its reading failed. */
  function missing(load: { fault: typeof siteLoad.fault }, peer: string): string {
    return load.fault === "unfunded" || load.fault === "proof" ? folioFaultCopy(load.fault) : `${peer} is not available. Try later.`;
  }

  function detail(id: GlanceId | ShelfId | "tasks"): ReactNode {
    switch (id) {
      case "valuation":
        return <PropertyValue row={row} />;
      case "weather":
        return (
          <PropertyWeather
            propertyId={row.id}
            propertyName={row.name}
            officeId={row.officeId}
            plotId={row.goodearth_plot_id}
            canWrite={canWrite}
            preloaded={weatherLoad}
            site={{ ...siteLoad, retry: rereadSite }}
          />
        );
      case "home":
        return (
          <div className="stack">
            {homeLoad.failed
              ? <FolioNotice fault={homeLoad.fault} message={missing(homeLoad, "HomeData")} onRetry={homeLoad.retry} />
              : <ResidenceCard propertyId={row.id} homeId={row.homedata_home_id} canLink={canWrite} preloaded={homeLoad.data} onRetry={homeLoad.retry} />}
            {canWrite && /connect homedata/i.test(homeLoad.message) ? <PeerConnect peer="homedata" onConnected={homeLoad.retry} /> : null}
          </div>
        );
      case "site":
        return (
          <div className="stack">
            {outlined ? <ParcelOutline geometry={row.geometry} label={`${row.name} parcel outline`} /> : null}
            {row.goodearth_plot_id ? (
              <a className="chip property-plot" href={goodEarthPlotUrl(row.goodearth_plot_id)} target="_blank" rel="noopener noreferrer">
                Open the plot in GoodEarth
              </a>
            ) : null}
            {siteLoad.data?.site_code === "insufficient_balance" ? (
              <div className="wx-gap" role="status">
                <p className="muted">Terrain, soil and climate come from GoodEarth. Your GoodEarth account needs more credits to read them.</p>
                <a className="chip" href={GOODEARTH_ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
                  Add GoodEarth credits <ExternalLink size={14} aria-hidden="true" />
                </a>
                <button type="button" className="chip" onClick={rereadSite}>Retry</button>
              </div>
            ) : null}
            {siteLoad.failed
              ? <FolioNotice fault={siteLoad.fault} message={missing(siteLoad, "GoodEarth")} onRetry={siteLoad.retry} />
              : <PropertySite propertyId={row.id} officeId={row.officeId} plotId={row.goodearth_plot_id} preloaded={siteLoad.data} onRetry={rereadSite} />}
            {row.boundary_description ? <PropertyBoundary text={row.boundary_description} /> : null}
            {canWrite && /connect goodearth/i.test(siteLoad.message) ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={siteLoad.retry} /> : null}
          </div>
        );
      case "tasks":
        return <AssetTasks officeId={row.officeId} kind="property" id={row.id} name={row.name} canWrite={canWrite} />;
      case "people":
        return <PropertyPeople officeId={row.officeId} propertyId={row.id} name={row.name} owner={row.owner_name} />;
      case "files":
        return (
          <AttachmentsPanel
            officeId={row.officeId}
            subjectRef={folioRecordRef(row.officeId, "property", row.id)}
            kind="property"
            name={row.name}
            canWrite={canWrite}
          />
        );
      case "sops": {
        const ref = folioSubjectRef(row.officeId, "property", row.id);
        return <SopsPanel officeId={row.officeId} canWrite={canWrite} subjectRef={ref} subjects={[{ ref, label: row.name }]} />;
      }
      case "commissions":
        return <CommissionsPanel officeId={row.officeId} kind="property" id={row.id} name={row.name} />;
      case "budgets":
        return <PropertyBudget row={row} />;
      case "records":
        return <PropertyRecords row={row} />;
    }
  }

  const glances: { id: GlanceId; art: ReactNode; figure: ReactNode; note?: ReactNode; loading?: boolean }[] = [
    {
      id: "valuation",
      art: <Coins size={30} strokeWidth={1.4} />,
      figure: value != null ? <span className="num">{usd(value)}</span> : "Not valued yet",
      note: split != null ? (
        <>
          <span className="glance-split" aria-hidden="true"><span style={{ width: `${split * 100}%` }} /></span>
          <span>Land <span className="num">{Math.round(split * 100)}%</span>, buildings <span className="num">{100 - Math.round(split * 100)}%</span></span>
        </>
      ) : row.estimated_value_usd != null ? "Estimate" : row.assessed_year != null ? <><span className="num">{row.assessed_year}</span> assessment</> : undefined,
    },
    {
      id: "weather",
      loading: weatherLoad.loading,
      art: <span className="weather-glyph">{today?.sky.emoji ?? weather.find((fact) => fact.glyph)?.glyph ?? "🌡️"}</span>,
      figure: sky ? <span className="num">{sky.value}</span> : today ? today.sky.label : weatherLoad.failed ? "No reading" : "No readings yet",
      note: weatherLoad.failed
        ? missing(weatherLoad, "FieldData")
        : !sky ? ahead : weather.filter((fact) => fact !== sky).map((fact) => <span key={fact.key} className="num" title={fact.label}>{fact.value}</span>),
    },
    {
      id: "home",
      loading: homeLoad.loading,
      art: counts?.devices
        ? <GlanceRing share={counts.reachable / counts.devices}><House size={20} strokeWidth={1.5} /></GlanceRing>
        : <House size={30} strokeWidth={1.4} />,
      figure: homeLoad.failed ? "No reading" : counts ? (
        <><span className="num">{counts.reachable}</span> of <span className="num">{counts.devices}</span> online</>
      ) : home?.linked ? (home.homes?.length ?? 1) > 1 ? `${home.homes?.length} homes` : "Linked" : "Not linked",
      note: homeLoad.failed
        ? missing(homeLoad, "HomeData")
        : counts
          ? home?.publishing === "live" ? "HomeData live" : home?.publishing_label
          : home?.linked === false ? "No home is linked to this residence yet." : undefined,
    },
    {
      id: "site",
      loading: siteLoad.loading,
      art: outlined ? <ParcelOutline geometry={row.geometry} label="" /> : <Mountain size={30} strokeWidth={1.4} />,
      figure: row.acreage != null ? <span className="num">{formatArea(row.acreage, units)}</span> : "Ground",
      note: siteLoad.failed ? missing(siteLoad, "GoodEarth") : ground?.value || siteGap(siteLoad.data),
    },
  ];
  const title = open ? open === "tasks" ? "Tasks" : TITLES[open as GlanceId] ?? SHELVES.find((shelf) => shelf.id === open)?.label ?? "" : "";

  return (
    <section className="property-detail" aria-label={row.name} data-lens={lens}>
      <div className="property-view">
        <PropertyHero
          row={row}
          mapAction={canWrite ? (
            <button
              type="button"
              className="chip chip-icon"
              title={row.location ? "Locate again" : "Locate"}
              aria-label={row.location ? "Locate again" : "Locate"}
              onClick={() => void locate()}
              disabled={locating}
            >
              <MapPin size={16} strokeWidth={1.9} aria-hidden="true" />
            </button>
          ) : null}
        />
        <div className="glance-row" role="group" aria-label="At a glance">
          {glances.map((glance) => (
            <GlanceTile key={glance.id} {...glance} title={TITLES[glance.id]} onOpen={() => setOpen(glance.id)} />
          ))}
        </div>
      </div>
      {connect ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={() => { setConnect(false); void locate(); }} /> : null}
      {locateNote ? <p className="muted property-note" role="status">{locateNote}</p> : null}
      {unfunded.length ? <FolioNotice fault="unfunded" onRetry={() => unfunded.forEach((load) => load.retry())} /> : null}
      <AssetTasksBand officeId={row.officeId} kind="property" id={row.id} onOpen={() => setOpen("tasks")} />
      <div className="chiclet-shelf">
        <div className="chiclet-row" role="group" aria-label={`Kept with ${row.name}`}>
          {SHELVES.map((shelf) => (
            <Chiclet key={shelf.id} {...shelf} onOpen={() => setOpen(shelf.id)} />
          ))}
        </div>
      </div>
      {open ? (
        <FolioDialog
          title={title}
          onClose={() => setOpen("")}
          wide={open === "weather" || open === "home"}
          fit={open === "tasks"}
          storageKey={`foliosteward:dialog-rect:property-${open === "weather" || open === "home" || open === "tasks" ? open : "tile"}`}
        >
          {detail(open)}
        </FolioDialog>
      ) : null}
    </section>
  );
}
