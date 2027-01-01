import { useState } from "react";
import { formatTemperature } from "@tollbooth-dpyc/web";
import { useAppShell, useUnits } from "@tollbooth-dpyc/web/react";
import {
  Cloud, CloudDrizzle, CloudFog, CloudHail, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplet, Droplets, ExternalLink,
  Gauge, Leaf, Moon, Navigation, Radio, Snowflake, Sprout, Sun, Sunrise, Sunset, Thermometer, TriangleAlert, Wind, type LucideIcon,
} from "lucide-react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { LoadingQuotes } from "./LoadingQuotes.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { GOODEARTH_ACCOUNT_URL, goodEarthWeatherUrl } from "../lib/goodearth.ts";
import { agoText, weatherSeen } from "../lib/homeHealth.ts";
import { propertyWeather, type FolioFault, type PropertySite, type WeatherResult } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import {
  againstNormal, airTemperature, almanacOf, clockTime, forecastDays, shortDate, stationTiles, stormReason,
  type Almanac, type StationTile,
} from "../lib/weatherBoard.ts";

/** GoodEarth's sky marks as line icons, so the board matches the rest of the app. */
const SKY: Record<string, LucideIcon> = {
  "☀️": Sun, "🌤️": CloudSun, "⛅": CloudSun, "☁️": Cloud, "🌫️": CloudFog, "🌦️": CloudDrizzle, "🌧️": CloudRain,
  "🧊": CloudHail, "🌨️": CloudSnow, "❄️": Snowflake, "⛈️": CloudLightning,
};
const TILE_ICON: Record<string, LucideIcon> = {
  relative_humidity: Droplets, wind_speed: Wind, wind_direction: Wind, pressure: Gauge, rain_total: CloudRain, rain_rate: CloudRain,
  solar_radiation: Sun, uv_index: Sun, soil_temperature: Thermometer, soil_moisture: Sprout, leaf_wetness: Leaf,
};

function SkyIcon({ emoji, size }: { emoji: string; size: number }) {
  const Icon = SKY[emoji] ?? Cloud;
  return <Icon size={size} strokeWidth={1.4} aria-hidden="true" />;
}

function Tile({ tile }: { tile: StationTile }) {
  const Icon = TILE_ICON[tile.kind] ?? Radio;
  return (
    <div className="wx-tile">
      <dt><Icon size={16} strokeWidth={1.6} aria-hidden="true" /> {tile.label}</dt>
      <dd>
        <span className="num wx-value">{tile.value}</span>
        {tile.note ? (
          <span className="muted wx-note">
            {/* The arrow flies with the wind, away from where it blows. */}
            {tile.bearing != null && tile.note !== "Calm" ? (
              <Navigation size={12} aria-hidden="true" style={{ transform: `rotate(${tile.bearing + 135}deg)` }} />
            ) : null}
            {tile.note}
          </span>
        ) : null}
        {tile.level != null ? <span className="wx-level" aria-hidden="true"><span style={{ width: `${tile.level * 100}%` }} /></span> : null}
      </dd>
    </div>
  );
}

function Fortnight({ almanac }: { almanac: Almanac }) {
  const units = useUnits();
  const days = forecastDays(almanac, units);
  const [picked, setPicked] = useState(0);
  const shown = days[picked] ?? days[0];
  if (!shown) return null;
  return (
    <section aria-label="Forecast">
      <h4 className="wx-heading">The next {days.length} days</h4>
      <div className="wx-days">
        {days.map((day, i) => (
          <button
            key={day.date}
            type="button"
            className="wx-day"
            aria-pressed={day === shown}
            aria-label={`${day.name} ${shortDate(day.date)}. ${day.detail}`}
            onClick={() => setPicked(i)}
          >
            <span className="wx-day-name">{day.name}</span>
            <SkyIcon emoji={day.sky.emoji} size={20} />
            <span className="wx-range">
              <span className="wx-range-bar" style={{ top: `${(1 - day.to) * 100}%`, bottom: `${day.from * 100}%` }}>
                <span className="num wx-high">{day.high}</span>
                <span className="num wx-low">{day.low}</span>
              </span>
            </span>
            <span className="num wx-chance">{day.chance ? <><Droplet size={10} aria-hidden="true" />{day.chance}</> : null}</span>
          </button>
        ))}
      </div>
      <p className="muted wx-detail" aria-live="polite">
        <strong>{shown.name}, {shortDate(shown.date)}.</strong> {shown.detail}
      </p>
    </section>
  );
}

function SunAndMoon({ almanac }: { almanac: Almanac }) {
  const { conditions, sun, moon } = almanac;
  const change = sun?.daylight_change_min_per_day;
  const facts: { label: string; value: string; note?: string; icon: LucideIcon }[] = [];
  const rise = clockTime(conditions?.sunrise);
  const set = clockTime(conditions?.sunset);
  if (rise) facts.push({ label: "Sunrise", value: rise, icon: Sunrise });
  if (set) facts.push({ label: "Sunset", value: set, icon: Sunset });
  if (conditions?.daylight_hours != null) {
    facts.push({
      label: "Daylight",
      value: `${conditions.daylight_hours.toFixed(1)} h`,
      note: change ? `${Math.abs(change).toFixed(1)} min ${change > 0 ? "longer" : "shorter"} each day` : undefined,
      icon: Sun,
    });
  }
  if (moon) {
    facts.push({
      label: "Moon",
      value: `${Math.round(moon.illumination * 100)}% lit`,
      note: [moon.name, moon.next_full ? `full ${shortDate(moon.next_full)}` : ""].filter(Boolean).join(", "),
      icon: Moon,
    });
  }
  if (!facts.length) return null;
  return (
    <section aria-label="Sun and moon">
      <h4 className="wx-heading">Sun and moon</h4>
      <dl className="wx-tiles">
        {facts.map(({ label, value, note, icon: Icon }) => (
          <div key={label} className="wx-tile">
            <dt><Icon size={16} strokeWidth={1.6} aria-hidden="true" /> {label}</dt>
            <dd>
              <span className="num wx-value">{value}</span>
              {note ? <span className="muted wx-note">{note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export interface SiteRead {
  data: PropertySite | null;
  failed: boolean;
  loading: boolean;
  /** Reads GoodEarth again, past the answer already held. */
  retry: () => void;
}

/** Why there is no forecast, and the one step that brings it. */
function ForecastGap({ site, plotId, officeId, canWrite }: { site: SiteRead; plotId: string; officeId: string; canWrite: boolean }) {
  if (site.loading) return <p className="muted" aria-busy="true">Reading the forecast from GoodEarth…</p>;
  if (!plotId) return canWrite ? <p className="muted">Link this property to a GoodEarth plot to see its forecast here.</p> : null;
  const fault = site.data?.site_code;
  if (fault === "goodearth_connect") {
    return (
      <div>
        <p className="muted">Connect GoodEarth to see the forecast for this plot.</p>
        <PeerConnect peer="goodearth" officeId={officeId} onConnected={site.retry} />
      </div>
    );
  }
  return (
    <div className="wx-gap" role="status">
      <p className="muted">
        {fault === "insufficient_balance"
          ? "The forecast needs more credits in your GoodEarth account."
          : "GoodEarth did not send a forecast just now."}
      </p>
      {fault === "insufficient_balance" ? (
        <a className="chip" href={GOODEARTH_ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
          Add GoodEarth credits <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : null}
      <button type="button" className="chip" onClick={site.retry}>Retry</button>
    </div>
  );
}

/**
 * The property's weather dashboard: what its FieldData station reports now,
 * and the forecast, sun, and moon GoodEarth holds for its plot.
 * With `preloaded` and `site` the page's own reads are shown and nothing is read again.
 */
export function PropertyWeather({
  propertyId,
  propertyName,
  officeId = "",
  plotId = "",
  canWrite = false,
  preloaded,
  site,
}: {
  propertyId: string;
  propertyName: string;
  officeId?: string;
  plotId?: string;
  canWrite?: boolean;
  preloaded?: { data: WeatherResult | null; failed: boolean; fault: FolioFault | null; message?: string; loading: boolean; retry: () => void };
  site?: SiteRead;
}) {
  const { session } = useAppShell();
  const units = useUnits();
  const fetched = useFolioLoad(session.signedIn && !preloaded, `weather:${propertyId}`, () => propertyWeather(propertyId), "The weather could not be read.");
  const load = preloaded ?? fetched;
  const readings = load.data?.readings ?? [];
  const almanac = almanacOf(site?.data?.climate);
  const plot = plotId || site?.data?.plot_id || "";
  const connected = Boolean(plot && site?.data && site.data.site_code !== "goodearth_connect");

  const air = airTemperature(readings);
  const tiles = stationTiles(readings, units, almanac);
  const today = almanac?.conditions;
  const seen = weatherSeen(load.data?.observed_at, readings);
  const normal = almanac ? againstNormal(almanac, units) : "";
  const storm = almanac?.pressure;

  return (
    <section className="wx" aria-label={`Weather at ${propertyName}`}>
      <header className="wx-head">
        <div>
          <h3 className="display wx-place">{propertyName}</h3>
          {load.data ? (
            <p className="muted wx-source">
              {[load.data.station?.name, seen ? `observed ${agoText(seen)}` : ""].filter(Boolean).join(", ")}
            </p>
          ) : null}
        </div>
        {connected ? (
          <a className="chip chip-accent" href={goodEarthWeatherUrl(plot)} target="_blank" rel="noopener noreferrer">
            Open in GoodEarth <ExternalLink size={14} aria-hidden="true" />
          </a>
        ) : null}
      </header>

      {load.loading ? <LoadingQuotes heading="Reading the weather…" /> : null}
      {load.failed ? <FolioNotice fault={load.fault} message={load.fault === "refused" ? load.message : undefined} onRetry={load.retry} /> : null}

      {air || today ? (
        <div className="wx-now">
          {today ? <SkyIcon emoji={today.sky.emoji} size={56} /> : <Thermometer size={56} strokeWidth={1.4} aria-hidden="true" />}
          {air ? <span className="display wx-temp">{formatTemperature(air.quantity, air.unit || "C", units)}</span> : null}
          {today ? (
            <div>
              <div className="wx-sky">{today.sky.label} today</div>
              <div className="muted">
                {[
                  today.high_f != null ? `High ${formatTemperature(today.high_f, "F", units)}` : "",
                  today.low_f != null ? `low ${formatTemperature(today.low_f, "F", units)}` : "",
                ].filter(Boolean).join(", ")}
              </div>
              {normal ? <div className="muted">{normal}</div> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {storm?.level && storm.level !== "none" ? (
        <p className="wx-storm" role="status">
          <TriangleAlert size={18} aria-hidden="true" />
          <span><strong>{storm.level.replace(/^./, (letter) => letter.toUpperCase())}.</strong> {stormReason(storm.reason ?? "", units)}</span>
        </p>
      ) : null}

      {tiles.length ? (
        <section aria-label="At the station now">
          <h4 className="wx-heading">At the station now</h4>
          <dl className="wx-tiles">{tiles.map((tile) => <Tile key={tile.key} tile={tile} />)}</dl>
        </section>
      ) : null}
      {load.data && !readings.length ? <EmptyState scene="oak" title="No current readings for this property yet." /> : null}

      {almanac ? (
        <>
          <Fortnight almanac={almanac} />
          <SunAndMoon almanac={almanac} />
        </>
      ) : site ? <ForecastGap site={site} plotId={plot} officeId={officeId} canWrite={canWrite} /> : null}
    </section>
  );
}
