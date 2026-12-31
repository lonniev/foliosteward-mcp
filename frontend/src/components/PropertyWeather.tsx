import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { propertyWeather, type WeatherReading } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";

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
  const facts = weatherFacts(weather);
  const station = weatherLoad.data?.station ?? "FieldData";
  const weatherKind = folioKind(weatherLoad.data != null, weatherLoad.failed, weatherLoad.loading, facts.length);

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
      {weatherLoad.failed ? null : facts.length === 0 && weatherLoad.data ? (
        <EmptyState scene="oak" title="No current readings for this property yet." />
      ) : (
        <div className="weather-grid">
          {facts.map((fact) => (
            <div key={fact.key}>
              <div className="kicker">{fact.label}</div>
              <div className="num">{fact.value}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
