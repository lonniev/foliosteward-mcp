import { useMemo, useState, type ReactNode } from "react";
import { TableShell, useAppShell, useUnits } from "@tollbooth-dpyc/web/react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { parseBoundary } from "../lib/boundary.ts";
import {
  FolioError,
  budgetSummary,
  folioRecordRef,
  folioSubjectRef,
  humanError,
  listCommissions,
  listDocuments,
  listStakeholders,
  listValuations,
  locateProperty,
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
import { markFolioChanged } from "../lib/folioQuery.ts";
import { almanacOf } from "../lib/weatherBoard.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";
import { PlotChip } from "./PlotChip.tsx";
import { useLens, type FolioLens } from "../lens.tsx";
import { FolioGhost } from "./FolioGhost.tsx";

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
import { LoadingQuotes } from "./LoadingQuotes.tsx";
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
  const units = useUnits();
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

  const weatherLoad = useFolioLoad(live, `weather:${row.id}`, () => propertyWeather(row.id), "The weather could not be read.");
  const siteLoad = useFolioLoad(live, `site:${row.id}`, () => propertySite(row.id));
  const homeLoad = useFolioLoad(live, `home:${row.id}`, () => residenceStatus({ property_id: row.id }));
  const detailLoading = weatherLoad.loading || siteLoad.loading || homeLoad.loading;
  const peopleLoad = useFolioLoad(live && open === "people", `people:${row.id}`, () => listStakeholders(row.officeId, subjectRef));
  const valuesLoad = useFolioLoad(live && open === "valuation", `values:${row.id}`, () => listValuations(row.officeId, subjectRef));
  const filesLoad = useFolioLoad(live && open === "files", `files:${row.id}`, () => listDocuments(row.officeId, { subject_ref: folioRecordRef(row.officeId, "property", row.id) }));
  const commissionsLoad = useFolioLoad(live && open === "commissions", `commissions:${row.id}`, () => listCommissions(row.officeId, "property", row.id));
  const budgetLoad = useFolioLoad(live && open === "budgets", `budget:${row.id}`, () => budgetSummary(row.officeId, { subject_ref: subjectRef }));

  const weather = weatherFacts(weatherLoad.data?.readings, units);
  const forecast = almanacOf(siteLoad.data?.climate) != null;
  const site = siteLoad.data ? siteSummary(siteLoad.data) : [];
  const boundary = row.boundary_description ? parseBoundary(row.boundary_description) : null;
  const home = homeLoad.data;
  const snapshotAt = home?.last_snapshot_at || "";
  const devices = home?.summary?.devices;
  const reachable = home?.summary?.reachable;
  const offline = home?.summary?.unreachable;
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
        summary: valuesLoad.data?.total ? <span className="num">{valuesLoad.data.total}</span> : <span className="muted">History</span>,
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
          siteLoad.fault === "unfunded" ? (
            <FolioGhost
              lens="steward"
              banner={(
                <span>
                  {row.goodearth_plot_id ? <PlotChip plotId={row.goodearth_plot_id} /> : null}{" "}
                  <FolioNotice fault="unfunded" onRetry={siteLoad.retry} />
                </span>
              )}
            />
          ) : (
            <span>
              {row.goodearth_plot_id ? <PlotChip plotId={row.goodearth_plot_id} /> : null}{" "}
              GoodEarth is not available. Try later.
            </span>
          )
        ) : site.length ? (
          <span>
            {site.find((fact) => fact.label === "Drainage")?.value || site[0].value}
          </span>
        ) : (
          <span className="muted">{siteLoad.data?.site_note || "No site data yet"}</span>
        ),
        detail: (
          <div className="stack">
            {row.goodearth_plot_id ? <PlotChip plotId={row.goodearth_plot_id} /> : <p className="muted">No plot linked</p>}
            <PropertySite propertyId={row.id} officeId={row.officeId} plotId={row.goodearth_plot_id} preloaded={siteLoad.data} />
            {canWrite ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={siteLoad.retry} /> : null}
          </div>
        ),
      },
      {
        id: "weather",
        title: "Weather",
        empty: !weatherLoad.failed && !weatherLoad.data?.readings?.length && !forecast && Boolean(weatherLoad.data),
        addLabel: "Add station",
        summary: weatherLoad.failed ? (
          weatherLoad.fault === "unfunded" ? (
            <FolioGhost lens="steward" banner={<FolioNotice fault="unfunded" onRetry={weatherLoad.retry} />} />
          ) : (
            <FolioNotice fault={weatherLoad.fault} onRetry={weatherLoad.retry} />
          )
        ) : weather.length ? (
          <span className="muted">{forecast ? "Onsite, and the days ahead" : "Onsite"}</span>
        ) : forecast ? (
          <span className="muted">The days ahead</span>
        ) : (
          <span className="muted">No readings yet</span>
        ),
        detail: (
          <PropertyWeather
            propertyId={row.id}
            propertyName={row.name}
            officeId={row.officeId}
            plotId={row.goodearth_plot_id}
            canWrite={canWrite}
            preloaded={weatherLoad}
            site={{ ...siteLoad, retry: () => void markFolioChanged("property_site").then(siteLoad.retry) }}
          />
        ),
      },
      {
        id: "home",
        title: "Home",
        empty: false,
        addLabel: "Link home",
        summary: homeLoad.failed ? (
          homeLoad.fault === "unfunded" ? (
            <FolioGhost
              lens="steward"
              banner={(
                <span>
                  {row.homedata_home_id ? `HomeData home ${row.homedata_home_id} is linked.` : null}{" "}
                  <FolioNotice fault="unfunded" onRetry={homeLoad.retry} />
                </span>
              )}
            />
          ) : (
            <span>
              {row.homedata_home_id ? `HomeData home ${row.homedata_home_id} is linked.` : null}{" "}
              HomeData is not available. Try later.
            </span>
          )
        ) : devices != null ? (
          <span>
            {home?.publishing === "live"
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
            <ResidenceCard propertyId={row.id} homeId={row.homedata_home_id} canLink={canWrite} preloaded={homeLoad.data} />
            {canWrite ? <PeerConnect peer="homedata" onConnected={homeLoad.retry} /> : null}
          </div>
        ),
      },
      {
        id: "people",
        title: "People",
        empty: true,
        addLabel: "Load people",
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
            name={row.name}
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
        empty: true,
        addLabel: "Load commissions",
        summary: commissionsLoad.data?.rows.length ? (
          <span className="num">{commissionsLoad.data.rows.length}</span>
        ) : (
          <span className="muted">None yet</span>
        ),
        detail: <CommissionsPanel officeId={row.officeId} kind="property" id={row.id} name={row.name} preloaded={commissionsLoad.data} />,
      },
      {
        id: "files",
        title: "Files",
        empty: true,
        addLabel: "Load files",
        summary: filesLoad.data?.rows.length ? <span className="num">{filesLoad.data.rows.length}</span> : <span className="muted">None yet</span>,
        detail: (
          <AttachmentsPanel
            officeId={row.officeId}
            subjectRef={folioRecordRef(row.officeId, "property", row.id)}
            kind="property"
            name={row.name}
            canWrite={canWrite}
            preloaded={filesLoad.data}
          />
        ),
      },
      {
        id: "sops",
        title: "SOPs",
        empty: true,
        addLabel: "Load SOPs",
        summary: <span className="muted">Open to load</span>,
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
        empty: true,
        addLabel: "Load budgets",
        summary: <span className="muted">Open to load</span>,
        detail: budgetLoad.loading ? (
          <p className="muted">Reading the budget…</p>
        ) : budgetLoad.data?.rows.length ? (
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
    return defs;
  }, [
    boundary, budgetLoad, canWrite, commissionsLoad, devices, filesLoad, forecast, home, homeLoad, listed, offline,
    peopleLoad, reachable, row, site, siteLoad, snapshotAt, subjectRef, units, valuesLoad, weather,
    weatherLoad,
  ]);

  const chipIds = new Set<TileId>(["files", "sops", "commissions", "budgets", "people"]);
  const filled = tiles.filter((tile) => !tile.empty);
  const empty = tiles.filter((tile) => tile.empty && chipIds.has(tile.id));
  const opened = tiles.find((tile) => tile.id === open);

  return (
    <section className={`property-detail property-detail-${lens}`} aria-label={row.name} data-lens={lens}>
      <PropertyHero row={row} weather={weather} lens={lens} />
      {detailLoading ? <LoadingQuotes heading="Reading the property…" /> : null}
      {canWrite ? (
        <div className="card-actions">
          <button type="button" className="chip" onClick={() => void locate()} disabled={locating}>
            {row.location ? "Locate again" : "Locate"}
          </button>
        </div>
      ) : null}
      {connect ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={() => { setConnect(false); void locate(); }} /> : null}
      {locateNote ? <p className="muted" role="status">{locateNote}</p> : null}
      {lens === "steward" && (row.parcel_id || (row.deed_book && row.deed_page)) ? (
        <dl className="record-dl property-record">
          {row.parcel_id ? <div><dt>Parcel</dt><dd className="mono">{row.parcel_id}</dd></div> : null}
          {row.deed_book && row.deed_page ? <div><dt>Deed</dt><dd className="mono">{`${row.deed_book}/${row.deed_page}`}</dd></div> : null}
        </dl>
      ) : null}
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
        <FolioDialog
          title={opened.title}
          onClose={() => setOpen("")}
          wide={opened.id === "weather"}
          storageKey={`foliosteward:dialog-rect:property-${opened.id === "weather" ? "weather" : "tile"}`}
        >
          {opened.detail}
        </FolioDialog>
      ) : null}
    </section>
  );
}
