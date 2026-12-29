import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { propertyWeather, type WeatherReading } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

function readingLabel(kind: string): string {
  return kind.replaceAll("_", " ");
}

/** Onsite weather from the property's FieldData station. */
export function PropertyWeather({ propertyId, propertyName }: { propertyId: string; propertyName: string }) {
  const { session } = useAppShell();
  const live = session.signedIn;
  const weatherLoad = useFolioLoad(live, propertyId, async () => {
    const answer = await propertyWeather(propertyId);
    return {
      readings: answer.readings ?? [],
      station: answer.station?.name ?? "FieldData",
    };
  });

  const weather: WeatherReading[] = weatherLoad.data?.readings ?? [];
  const station = weatherLoad.data?.station ?? "FieldData";
  const weatherKind = folioKind(weatherLoad.data != null, weatherLoad.failed, weatherLoad.loading, weather.length);

  return (
    <section className="card" style={{ padding: "0.9rem", marginTop: "0.9rem" }} aria-labelledby="weather-panel">
      <div className="kicker">Onsite weather</div>
      <h3 id="weather-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
        Weather
      </h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {propertyName} · {station}
      </p>
      <FolioSource kind={weatherKind} noun="weather" />
      {weatherLoad.failed ? <FolioNotice fault={weatherLoad.fault} onRetry={weatherLoad.retry} scene="oak" /> : null}
      {weatherLoad.failed ? null : weather.length === 0 && weatherLoad.data ? (
        <EmptyState scene="oak" title="No current readings for this property yet." />
      ) : (
        <div className="weather-grid">
          {weather.map((reading) => (
            <div key={reading.sensor_kind}>
              <div className="kicker">{readingLabel(reading.sensor_kind)}</div>
              <div className="num">
                {reading.quantity}
                {reading.unit ? ` ${reading.unit}` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
