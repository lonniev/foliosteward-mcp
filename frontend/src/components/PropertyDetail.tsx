import { useMemo, useState, type ReactNode } from "react";
import { TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { parseBoundary } from "../lib/boundary.ts";
import {
  FolioError,
  budgetSummary,
  folioRecordRef,
  folioSubjectRef,
  humanError,
  listBookings,
  listCommissions,
  listDocuments,
  listSops,
  listStakeholders,
  listValuations,
  locateProperty,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
  savedPropertyFromLive,
} from "../lib/mcp.ts";
import { PeerConnect } from "./PeerConnect.tsx";
import { usd, usdExact } from "../lib/money.ts";
import { siteSummary } from "../lib/siteFacts.ts";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";
import { useLens, type FolioLens } from "../lens.tsx";

function useDetailLens(): FolioLens {
  try {
    return useLens().lens;
  } catch {
    return "principal";
  }
}
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { BentoGrid, BentoTile } from "./BentoGrid.tsx";
import { CommissionsPanel } from "./CommissionsPanel.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { PropertyHero } from "./PropertyHero.tsx";
import { PropertySite } from "./PropertySite.tsx";
import { PropertyWeather } from "./PropertyWeather.tsx";
import { ResidenceCard } from "./ResidenceCard.tsx";
import { SopsPanel } from "./SopsPanel.tsx";
import { SubjectFacts } from "./SubjectFacts.tsx";

type TileId =
  | "boundary"
  | "valuation"
  | "site"
  | "weather"
  | "home"
  | "people"
  | "commissions"
  | "files"
  | "sops"
  | "budgets"
  | "notes";

interface TileDef {
  id: TileId;
  title: string;
  empty: boolean;
  addLabel: string;
  summary: ReactNode;
  detail: ReactNode;
  wide?: boolean;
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
  const { session } = useAppShell();
  const live = session.signedIn;
  const subjectRef = folioSubjectRef(row.officeId, "property", row.id);
  const [open, setOpen] = useState<TileId | "">("");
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
      if (answer.status !== "located") setLocateNote(answer.message || "GoodEarth could not place this property.");
    } catch (err) {
      if (err instanceof FolioError && err.code === "goodearth_connect") setConnect(true);
      else setLocateNote(err instanceof FolioError ? err.message : humanError(err));
    } finally {
      setLocating(false);
    }
  }

  const weatherLoad = useFolioLoad(live, `weather:${row.id}`, () => propertyWeather(row.id));
  const siteLoad = useFolioLoad(live, `site:${row.id}`, () => propertySite(row.id));
  const homeLoad = useFolioLoad(live, `home:${row.id}`, () => residenceStatus({ property_id: row.id }));
  const badgeLoad = useFolioLoad(live, `badge:${row.id}`, () => propertyHomeStatus(row.id));
  const peopleLoad = useFolioLoad(live, `people:${row.id}`, () => listStakeholders(row.officeId, subjectRef));
  const valuesLoad = useFolioLoad(live, `values:${row.id}`, () => listValuations(row.officeId, subjectRef));
  const staysLoad = useFolioLoad(live, `stays:${row.id}`, () => listBookings(row.officeId, subjectRef));
  const filesLoad = useFolioLoad(live, `files:${row.id}`, () => listDocuments(row.officeId, { subject_ref: folioRecordRef(row.officeId, "property", row.id) }));
  const sopsLoad = useFolioLoad(live, `sops:${row.id}`, () => listSops(row.officeId, { subject_ref: subjectRef }));
  const budgetLoad = useFolioLoad(live, `budget:${row.id}`, () => budgetSummary(row.officeId, { subject_ref: subjectRef }));
  const commissionsLoad = useFolioLoad(live, `commissions:${row.id}`, () => listCommissions(row.officeId, "property", row.id));

  const weather = weatherFacts(weatherLoad.data?.readings);
  const site = siteLoad.data ? siteSummary(siteLoad.data) : [];
  const boundary = row.boundary_description ? parseBoundary(row.boundary_description) : null;
  const home = homeLoad.data;
  const snapshotAt = home?.last_snapshot_at || badgeLoad.data?.summary?.taken_at || badgeLoad.data?.presence?.last_seen || "";
  const devices = home?.summary?.devices ?? badgeLoad.data?.summary?.devices;
  const reachable = home?.summary?.reachable ?? badgeLoad.data?.summary?.reachable;
  const offline = home?.summary?.unreachable ?? badgeLoad.data?.summary?.unreachable;
  const listed = row.estimated_value_usd ?? row.assessed_total;

  const tiles = useMemo<TileDef[]>(() => {
    const defs: TileDef[] = [
      {
        id: "boundary",
        title: "Boundary",
        empty: !boundary,
        addLabel: "Add boundary",
        summary: boundary?.courses.length ? (
          <span>
            <span className="num">{boundary.courses.length}</span> courses
            {row.acreage != null ? <> · <span className="num">{row.acreage}</span> ac</> : null}
          </span>
        ) : (
          <span className="muted">No courses yet</span>
        ),
        detail: boundary ? (
          <div className="stack">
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
              {boundary.perimeter ? <p>{boundary.perimeter}</p> : null}
              {boundary.acreage ? <p>{boundary.acreage}</p> : null}
              {boundary.caveat ? <p>{boundary.caveat}</p> : null}
            </details>
          </div>
        ) : null,
        wide: true,
      },
      {
        id: "valuation",
        title: "Valuation",
        empty: listed == null && !(valuesLoad.data?.total),
        addLabel: "Add value",
        summary: listed != null ? <span className="num">{usd(listed)}</span> : <span className="muted">No value yet</span>,
        detail: (
          <dl className="record-dl">
            {row.assessed_total != null ? <div><dt>Listed value</dt><dd className="num">{usd(row.assessed_total)}</dd></div> : null}
            {row.estimated_value_usd != null ? <div><dt>Estimate</dt><dd className="num">{usd(row.estimated_value_usd)}</dd></div> : null}
            {row.assessed_year != null ? <div><dt>Grand List</dt><dd className="num">{row.assessed_year}</dd></div> : null}
            {row.valuation_source ? <div><dt>Source</dt><dd>{row.valuation_source}</dd></div> : null}
            {valuesLoad.data?.total ? <div><dt>Values</dt><dd className="num">{valuesLoad.data.total}</dd></div> : null}
          </dl>
        ),
      },
      {
        id: "site",
        title: "Site",
        empty: false,
        addLabel: "Add plot",
        summary: siteLoad.failed ? (
          <span>
            {row.goodearth_plot_id ? `GoodEarth plot ${row.goodearth_plot_id} is linked.` : null}{" "}
            {siteLoad.fault === "unfunded" ? "Not enough credits for this folio call." : "GoodEarth is not available. Try later."}
          </span>
        ) : site.length ? (
          <span>
            {row.goodearth_plot_id ? `GoodEarth plot ${row.goodearth_plot_id}` : null}{" "}
            {site.find((fact) => fact.label === "Drainage")?.value || site[0].value}
          </span>
        ) : (
          <span className="muted">{siteLoad.data?.site_note || "No site data yet"}</span>
        ),
        detail: <PropertySite propertyId={row.id} officeId={row.officeId} plotId={row.goodearth_plot_id} />,
      },
      {
        id: "weather",
        title: "Weather",
        empty: !weatherLoad.failed && weather.length === 0 && Boolean(weatherLoad.data),
        addLabel: "Add station",
        summary: weatherLoad.failed ? (
          <FolioNotice fault={weatherLoad.fault} onRetry={weatherLoad.retry} />
        ) : weather.length ? (
          <span className="num">{weather[0].value}</span>
        ) : (
          <span className="muted">No readings yet</span>
        ),
        detail: <PropertyWeather propertyId={row.id} propertyName={row.name} />,
      },
      {
        id: "home",
        title: "Home",
        empty: false,
        addLabel: "Link home",
        summary: homeLoad.failed ? (
          <span>
            {row.homedata_home_id ? `HomeData home ${row.homedata_home_id} is linked.` : null}{" "}
            {homeLoad.fault === "unfunded" ? "Not enough credits for this folio call." : "HomeData is not available. Try later."}
          </span>
        ) : devices != null ? (
          <span>
            {badgeLoad.data?.presence?.state === "live"
              ? "HomeData live"
              : home?.publishing_label || "Home"} ·{" "}
            <span className="num">{reachable ?? 0}</span> reachable · <span className="num">{offline ?? 0}</span> offline
          </span>
        ) : home?.linked === false ? (
          <span>No home is linked to this residence yet.</span>
        ) : (
          <span className="muted">
            {home?.homes?.length ? `${home.homes.length} home${home.homes.length === 1 ? "" : "s"} linked` : home?.linked ? "Home linked" : "No home linked"}
          </span>
        ),
        detail: (
          <div className="stack">
            <ResidenceCard
              propertyId={row.id}
              homeId={row.homedata_home_id}
              canLink={canWrite}
            />
            {snapshotAt ? <p className="muted">Last snapshot {snapshotAt}</p> : null}
            {home?.summary?.attention?.length ? (
              <details>
                <summary>Offline devices</summary>
                <ul className="home-sensors">
                  {home.summary.attention.map((item) => (
                    <li key={`${item.room}-${item.accessory}`} className="chip">
                      {item.accessory} · {item.room}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ),
      },
      {
        id: "people",
        title: "People",
        empty: !peopleLoad.failed && (peopleLoad.data?.rows.length ?? 0) === 0 && Boolean(peopleLoad.data),
        addLabel: "Add person",
        summary: peopleLoad.data?.rows.length ? (
          <span>
            <span className="num">{peopleLoad.data.rows.length}</span> stakeholders
          </span>
        ) : (
          <span className="muted">No stakeholders yet</span>
        ),
        detail: (
          <SubjectFacts
            officeId={row.officeId}
            kind="property"
            id={row.id}
            economics={{
              estimated_value_usd: row.estimated_value_usd,
              valuation_source: row.valuation_source,
              valuation_as_of: row.valuation_as_of,
              monthly_income_usd: row.monthly_income_usd,
              monthly_carrying_cost_usd: row.monthly_carrying_cost_usd,
            }}
          />
        ),
      },
      {
        id: "commissions",
        title: "Commissions",
        empty: !commissionsLoad.failed && (commissionsLoad.data?.rows.length ?? 0) === 0 && Boolean(commissionsLoad.data),
        addLabel: "Add commission",
        summary: commissionsLoad.data?.rows.length ? (
          <span className="num">{commissionsLoad.data.rows.length}</span>
        ) : (
          <span className="muted">None yet</span>
        ),
        detail: <CommissionsPanel officeId={row.officeId} kind="property" id={row.id} name={row.name} />,
      },
      {
        id: "files",
        title: "Files",
        empty: !filesLoad.failed && (filesLoad.data?.rows.length ?? 0) === 0 && Boolean(filesLoad.data),
        addLabel: "Add file",
        summary: filesLoad.data?.rows.length ? <span className="num">{filesLoad.data.rows.length}</span> : <span className="muted">None yet</span>,
        detail: (
          <AttachmentsPanel
            officeId={row.officeId}
            subjectRef={folioRecordRef(row.officeId, "property", row.id)}
            kind="property"
            name={row.name}
            canWrite={canWrite}
          />
        ),
      },
      {
        id: "sops",
        title: "SOPs",
        empty: !sopsLoad.failed && (sopsLoad.data?.rows.length ?? 0) === 0 && Boolean(sopsLoad.data),
        addLabel: "Add SOP",
        summary: sopsLoad.data?.rows.length ? <span className="num">{sopsLoad.data.rows.length}</span> : <span className="muted">None yet</span>,
        detail: (
          <SopsPanel
            officeId={row.officeId}
            canWrite={canWrite}
            subjects={[{ ref: subjectRef, label: row.name }]}
          />
        ),
      },
      {
        id: "budgets",
        title: "Budgets",
        empty: !budgetLoad.failed && !(budgetLoad.data?.rows.length) && Boolean(budgetLoad.data),
        addLabel: "Add budget",
        summary: budgetLoad.data?.rows.length ? (
          <span className="num">{usdExact(budgetLoad.data.total.budgeted)}</span>
        ) : (
          <span className="muted">None yet</span>
        ),
        detail: budgetLoad.data?.rows.length ? (
          <dl className="record-dl">
            <div><dt>Budgeted</dt><dd className="num">{usdExact(budgetLoad.data.total.budgeted)}</dd></div>
            <div><dt>Actual</dt><dd className="num">{usdExact(budgetLoad.data.total.paid)}</dd></div>
            <div><dt>Remaining</dt><dd className="num">{usdExact(budgetLoad.data.total.remaining)}</dd></div>
          </dl>
        ) : (
          <p className="muted">No budget on this property yet.</p>
        ),
      },
    ];
    if (row.notes) {
      defs.push({
        id: "notes",
        title: "Notes",
        empty: false,
        addLabel: "Add notes",
        summary: <span>{row.notes}</span>,
        detail: <p>{row.notes}</p>,
      });
    }
    void staysLoad;
    return defs;
  }, [
    boundary, budgetLoad, canWrite, commissionsLoad, devices, filesLoad, home, homeLoad, listed, offline,
    peopleLoad, reachable, row, site, siteLoad, snapshotAt, sopsLoad, staysLoad, subjectRef, valuesLoad, weather,
    weatherLoad,
  ]);

  const chipIds = new Set<TileId>(["files", "sops", "commissions", "budgets", "people"]);
  const filled = tiles.filter((tile) => !tile.empty);
  const empty = tiles.filter((tile) => tile.empty && chipIds.has(tile.id));
  const opened = tiles.find((tile) => tile.id === open);

  return (
    <section className={`property-detail property-detail-${lens}`} aria-label={row.name} data-lens={lens}>
      <PropertyHero row={row} weather={weather} lens={lens} />
      {canWrite ? (
        <div className="card-actions">
          <button type="button" className="chip" onClick={() => void locate()} disabled={locating}>
            {row.location ? "Locate again" : "Locate"}
          </button>
        </div>
      ) : null}
      {connect ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={() => { setConnect(false); void locate(); }} /> : null}
      {locateNote ? <p className="muted" role="status">{locateNote}</p> : null}
      {lens === "steward" ? (
        <dl className="record-dl property-record">
          <div><dt>Parcel</dt><dd className="mono">{row.parcel_id || "—"}</dd></div>
          <div><dt>Deed</dt><dd className="mono">{row.deed_book && row.deed_page ? `${row.deed_book}/${row.deed_page}` : "—"}</dd></div>
          <div><dt>Plot</dt><dd className="mono">{row.goodearth_plot_id || "—"}</dd></div>
        </dl>
      ) : null}
      {row.goodearth_plot_id ? <p className="muted">GoodEarth plot {row.goodearth_plot_id}</p> : null}
      <BentoGrid lens={lens}>
        {filled.map((tile) => (
          <BentoTile key={tile.id} id={tile.id} title={tile.title} summary={tile.summary} onOpen={() => setOpen(tile.id)} wide={tile.wide} />
        ))}
      </BentoGrid>
      {empty.length ? (
        <div className="property-empty-row" aria-label="Empty sections">
          {empty.map((tile) => (
            <button key={tile.id} type="button" className="chip" onClick={() => setOpen(tile.id)}>
              {canWrite ? tile.addLabel : tile.title}
            </button>
          ))}
        </div>
      ) : null}
      {opened ? (
        <FolioDialog title={opened.title} onClose={() => setOpen("")} storageKey="foliosteward:dialog-rect:property-tile">
          {opened.detail}
        </FolioDialog>
      ) : null}
    </section>
  );
}
