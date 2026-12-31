import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { LoadingQuotes } from "./LoadingQuotes.tsx";
import { propertyWeather, type WeatherReading } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";

/** Onsite weather from the property's FieldData station. */
export function PropertyWeather({
  propertyId,
  propertyName,
  preloaded,
}: {
  propertyId: string;
  propertyName: string;
  preloaded?: { readings?: WeatherReading[]; station?: { name?: string } } | null;
}) {
  const { session } = useAppShell();
  const live = session.signedIn && preloaded === undefined;
  const weatherLoad = useFolioLoad(live, propertyId, async () => {
    const answer = await propertyWeather(propertyId);
    return {
      readings: answer.readings ?? [],
      station: answer.station?.name ?? "FieldData",
    };
  });
  const loaded = preloaded !== undefined
    ? { data: preloaded ? { readings: preloaded.readings ?? [], station: preloaded.station?.name ?? "FieldData" } : null, failed: false, fault: null, loading: false, retry: () => undefined }
    : weatherLoad;

  const weather: WeatherReading[] = loaded.data?.readings ?? [];
  const facts = weatherFacts(weather);
  const station = loaded.data?.station ?? "FieldData";
  const weatherKind = folioKind(loaded.data != null, loaded.failed, loaded.loading, facts.length);

  return (
    <section className="card" style={{ padding: "0.9rem", marginTop: "0.9rem" }} aria-labelledby="weather-panel">
      <div className="kicker">Onsite weather</div>
      <h3 id="weather-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
        Weather
      </h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {propertyName} · {station}
      </p>
      {loaded.loading ? <LoadingQuotes heading="Reading the weather…" /> : <FolioSource kind={weatherKind} noun="weather" />}
      {loaded.failed ? <FolioNotice fault={loaded.fault} onRetry={loaded.retry} scene="oak" /> : null}
      {loaded.failed || loaded.loading ? null : facts.length === 0 && loaded.data ? (
        <EmptyState scene="oak" title="No current readings for this property yet." />
      ) : loaded.loading ? null : (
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
