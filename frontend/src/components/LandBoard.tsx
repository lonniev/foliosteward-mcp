import { useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { formatArea } from "@tollbooth-dpyc/web";
import { useUnits } from "@tollbooth-dpyc/web/react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { parseBoundary, type BoundaryCourse } from "../lib/boundary.ts";
import { GOODEARTH_ACCOUNT_URL, goodEarthPlotUrl } from "../lib/goodearth.ts";
import type { FolioFault, PropertySite } from "../lib/mcp.ts";
import { IMAGERY_ATTRIBUTION, placeText } from "../lib/places.ts";
import { groundCards, type GroundKey } from "../lib/siteFacts.ts";
import { sitePlan, type SitePlan } from "../lib/sitePlan.ts";
import { FolioNotice } from "./FolioNotice.tsx";
import { PeerConnect } from "./PeerConnect.tsx";

export interface LandRead {
  data: PropertySite | null;
  failed: boolean;
  fault: FolioFault | null;
  message: string;
  loading: boolean;
  /** Reads GoodEarth again, past the answer already held. */
  retry: () => void;
}

/** The parcel drawn as a surveyor's plat over its aerial photograph: sides numbered to match the boundary, a north arrow and a scale. */
function PlanDrawing({ plan, label, lit, onLight }: { plan: SitePlan; label: string; lit: number | null; onLight: (course: number | null) => void }) {
  return (
    <svg className="plan" viewBox={`0 0 ${plan.width} ${plan.height}`} role="img" aria-label={label} onPointerLeave={() => onLight(null)}>
      {plan.tiles.map((tile) => (
        // A hair of overlap closes the seam between two squares.
        <image key={tile.url} href={tile.url} x={tile.x} y={tile.y} width={tile.size + 0.4} height={tile.size + 0.4} />
      ))}
      <path className="plan-around" fillRule="evenodd" d={`M0 0H${plan.width}V${plan.height}H0Z${plan.path}`} />
      {plan.sides.map(({ from, to, out, course }, index) => {
        const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const slant = (Math.atan((to[1] - from[1]) / (to[0] - from[0] || 1e-6)) * 180) / Math.PI;
        const line = { x1: from[0], y1: from[1], x2: to[0], y2: to[1] };
        return (
          <g key={index} className={course && course.course === lit ? "plan-side is-lit" : "plan-side"}>
            <line {...line} />
            <circle className="plan-corner" cx={from[0]} cy={from[1]} r={2.6} />
            {course ? (
              <>
                <line className="plan-reach" {...line} onPointerEnter={() => onLight(course.course)} />
                <text x={middle[0] + out[0] * 15} y={middle[1] + out[1] * 15} className="plan-number">{course.course}</text>
                {length > 95 ? (
                  <text transform={`translate(${middle[0] - out[0] * 13} ${middle[1] - out[1] * 13}) rotate(${slant})`} className="plan-length">{course.distance}</text>
                ) : null}
              </>
            ) : null}
          </g>
        );
      })}
      <g className="plan-north" transform={`translate(${plan.width - 20} ${plan.height - 17})`}>
        <path d="M0 -12 L5 7 L0 3 L-5 7 Z" />
        <text x={-15}>N</text>
      </g>
      <g className="plan-bar" transform={`translate(14 ${plan.height - 12})`}>
        <path d={`M0 -5 V0 H${plan.bar.length.toFixed(1)} V-5`} />
        <text x={plan.bar.length + 8}>{plan.bar.label}</text>
      </g>
      <text className="plan-credit" x={plan.width - 46} y={plan.height - 15}>{IMAGERY_ATTRIBUTION}</text>
    </svg>
  );
}

/** A small engraving for each reading. It is ornament, never a chart of this ground. */
const ENGRAVINGS: Record<GroundKey, ReactNode> = {
  terrain: (
    <>
      <path d="M-5 58C30 50 42 22 78 22s40 30 70 30 40-18 62-18" />
      <path d="M-5 47C26 40 44 11 78 11s44 29 72 29 38-15 60-15" />
      <path d="M-5 36C22 30 46 1 80 1s44 27 70 27 36-12 60-12" />
      <path d="M-5 69C34 62 44 34 78 34s38 30 68 30 42-20 64-20" />
    </>
  ),
  soil: (
    <>
      <path d="M-5 14C40 8 70 20 110 13s70-3 100 1" />
      <path d="M-5 30C40 25 70 36 110 29s70-3 100 1" />
      <path d="M-5 48C40 44 70 53 110 47s70-3 100 1" />
      <path strokeDasharray="1 9" d="M4 22C45 17 75 28 112 21s62-3 90 1M10 39C45 35 75 45 112 38s62-3 90 1M4 56C45 53 75 61 112 56s62-2 90 0" />
    </>
  ),
  climate: (
    <>
      <path d="M-5 54H205" />
      <path strokeDasharray="2 5" d="M28 54C48 10 152 10 172 54" />
      <circle className="ground-sun" cx="100" cy="21" r="8" />
      <path d="M100 7V3M100 39v-4M110 11l3-3M87 34l3-3M110 31l3 3M87 8l3 3" />
    </>
  ),
};

/** What stands between this page and GoodEarth's readings, and the one step that brings them. */
function GroundGap({ row, load, canWrite }: { row: SavedParcelProperty; load: LandRead; canWrite: boolean }) {
  const code = load.data?.site_code || load.data?.error_code;
  if (code === "goodearth_connect" || /connect goodearth/i.test(load.message)) {
    return canWrite
      ? <PeerConnect peer="goodearth" officeId={row.officeId} onConnected={load.retry} />
      : <p className="muted land-gap">GoodEarth is not connected yet.</p>;
  }
  if (load.failed) {
    const ours = load.fault === "unfunded" || load.fault === "proof";
    return <FolioNotice fault={load.fault} message={ours ? undefined : "GoodEarth is not available. Try later."} onRetry={load.retry} />;
  }
  if (!load.data) return null;
  if (code === "insufficient_balance") {
    return (
      <div className="land-gap" role="status">
        <p>GoodEarth reads these for you. Your account there needs more credits.</p>
        <div className="land-gap-acts">
          <a className="chip chip-accent" href={GOODEARTH_ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
            Add GoodEarth credits <ExternalLink size={14} aria-hidden="true" />
          </a>
          <button type="button" className="chip" onClick={load.retry}>Retry</button>
        </div>
      </div>
    );
  }
  if (load.data.errors?.terrain || load.data.errors?.soil || load.data.errors?.climate) {
    return (
      <div className="land-gap" role="status">
        <p>GoodEarth did not answer for all of these.</p>
        <button type="button" className="chip" onClick={load.retry}>Retry</button>
      </div>
    );
  }
  return load.data.site_note ? <p className="muted land-gap">{load.data.site_note}</p> : null;
}

function Courses({ courses, drawn, lit, onLight }: { courses: BoundaryCourse[]; drawn: Set<number>; lit: number | null; onLight: (course: number | null) => void }) {
  return (
    <ol className="courses" onPointerLeave={() => onLight(null)}>
      {courses.map((course) => {
        const words = (
          <>
            <span className="course-number">{course.course}</span>
            <span>{course.bearing}</span>
            <span className="num">{course.distance}</span>
          </>
        );
        return (
          <li key={course.course}>
            {drawn.has(course.course) ? (
              <button
                type="button"
                className="course"
                aria-pressed={lit === course.course}
                onPointerEnter={() => onLight(course.course)}
                onFocus={() => onLight(course.course)}
                onBlur={() => onLight(null)}
                onClick={() => onLight(course.course)}
              >
                {words}
              </button>
            ) : <div className="course">{words}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** A property's ground: the parcel drawn to scale, what GoodEarth reads there, and the boundary side by side. */
export function LandBoard({ row, load, canWrite }: { row: SavedParcelProperty; load: LandRead; canWrite: boolean }) {
  const units = useUnits();
  const [lit, setLit] = useState<number | null>(null);
  const boundary = row.boundary_description ? parseBoundary(row.boundary_description) : null;
  const courses = boundary?.courses ?? [];
  const plan = sitePlan(row.geometry, courses, units);
  const drawn = new Set(plan?.sides.flatMap((side) => (side.course ? [side.course.course] : [])));
  const around = /perimeter\s+([\d,.]+\s*(?:ft|feet|m)\b)/i.exec(boundary?.perimeter ?? "")?.[1];
  const plot = row.goodearth_plot_id || load.data?.plot_id || "";
  const parcel = row.parcel_id || String(load.data?.parcel?.parcel_id ?? "");
  const facts = [
    { label: "Town", value: [placeText(row.town), row.state].filter(Boolean).join(", ") },
    { label: "Parcel", value: parcel },
    { label: "Around the edge", value: around },
  ].filter((fact) => fact.value);

  return (
    <div className="land-board">
      <section className={plan ? "land-plate has-plan" : "land-plate"} aria-label="The ground">
        {plan ? <PlanDrawing plan={plan} label={`${row.name} parcel outline`} lit={lit} onLight={setLit} /> : null}
        <div className="land-words">
          <div className="value-figure">{row.acreage != null ? formatArea(row.acreage, units) : "Not measured yet"}</div>
          {facts.length ? (
            <dl>
              {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
            </dl>
          ) : null}
          {plot ? (
            <a href={goodEarthPlotUrl(plot)} target="_blank" rel="noopener noreferrer">
              Open the plot in GoodEarth<ExternalLink size={14} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </section>

      <section aria-label="Terrain, soil and climate">
        <div className="ground-cards" aria-busy={load.loading}>
          {groundCards(load.data, units).map((card) => (
            <article key={card.key} className="ground-card">
              <svg viewBox="0 0 200 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{ENGRAVINGS[card.key]}</svg>
              <div>
                <h3 className="value-head">{card.title}</h3>
                {card.figure ? <p className="ground-figure">{card.figure}</p> : null}
                <p className="muted">{card.figure ? card.notes.join(" · ") : load.loading ? "Reading…" : card.promise}</p>
              </div>
            </article>
          ))}
        </div>
        <GroundGap row={row} load={load} canWrite={canWrite} />
      </section>

      {boundary ? (
        <section aria-label="Boundary">
          <h3 className="value-head">Boundary</h3>
          {courses.length ? <Courses courses={courses} drawn={drawn} lit={lit} onLight={setLit} /> : null}
          <details>
            <summary>Survey text</summary>
            <p className="property-source">{boundary.source}</p>
          </details>
        </section>
      ) : null}
    </div>
  );
}
