import { useEffect, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import {
  humanError,
  listDeviceAlerts,
  listDevices,
  propertyWeather,
  type LiveAlert,
  type LiveDevice,
  type WeatherReading,
} from "../lib/mcp.ts";

const SAMPLE_WEATHER: WeatherReading[] = [
  { sensor_kind: "air_temperature", quantity: 6.2, unit: "°C", observed_at: "2026-12-28T08:00:00Z" },
  { sensor_kind: "relative_humidity", quantity: 81, unit: "%", observed_at: "2026-12-28T08:00:00Z" },
  { sensor_kind: "wind_speed", quantity: 3.4, unit: "m/s", observed_at: "2026-12-28T08:00:00Z" },
];

const SAMPLE_DEVICES: LiveDevice[] = [
  { id: "dev-hall", property_id: "houses", accessory: "Hall contact", room: "Hall", device_type: "contact", reachable: true, state: { open: false, battery: 88 }, last_seen: "2026-12-28T08:00:00Z" },
  { id: "dev-cellar", property_id: "houses", accessory: "Cellar leak", room: "Cellar", device_type: "leak", reachable: true, state: { leak: false, battery: 12 }, last_seen: "2026-12-28T07:40:00Z" },
  { id: "dev-gate", property_id: "houses", accessory: "North gate", room: "Drive", device_type: "contact", reachable: false, state: { open: true }, last_seen: "2026-12-27T22:10:00Z" },
];

const SAMPLE_ALERTS: LiveAlert[] = [
  { device_id: "dev-cellar", accessory: "Cellar leak", room: "Cellar", reasons: ["low_battery"], last_seen: "2026-12-28T07:40:00Z" },
  { device_id: "dev-gate", accessory: "North gate", room: "Drive", reasons: ["offline", "open"], last_seen: "2026-12-27T22:10:00Z" },
];

function readingLabel(kind: string): string {
  return kind.replaceAll("_", " ");
}

export function PropertyPanels({ propertyId, propertyName }: { propertyId: string; propertyName: string }) {
  const { session } = useAppShell();
  const live = session.signedIn;
  const [weather, setWeather] = useState<WeatherReading[]>(SAMPLE_WEATHER);
  const [station, setStation] = useState("Sample mast");
  const [devices, setDevices] = useState<LiveDevice[]>(SAMPLE_DEVICES);
  const [alerts, setAlerts] = useState<LiveAlert[]>(SAMPLE_ALERTS);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  useEffect(() => {
    if (!live) {
      setWeather(SAMPLE_WEATHER);
      setStation("Sample mast");
      setDevices(SAMPLE_DEVICES);
      setAlerts(SAMPLE_ALERTS);
      setWeatherError(null);
      setDeviceError(null);
      return;
    }
    let cancelled = false;
    propertyWeather(propertyId)
      .then((answer) => {
        if (cancelled) return;
        setWeather(answer.readings ?? []);
        setStation(answer.station?.name ?? "FieldData");
        setWeatherError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setWeather(SAMPLE_WEATHER);
        setStation("Sample mast");
        setWeatherError(humanError(err));
      });
    Promise.all([listDevices(propertyId), listDeviceAlerts(propertyId)])
      .then(([devicePage, alertPage]) => {
        if (cancelled) return;
        setDevices(devicePage.rows);
        setAlerts(alertPage.rows);
        setDeviceError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDevices(SAMPLE_DEVICES);
        setAlerts(SAMPLE_ALERTS);
        setDeviceError(humanError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [live, propertyId]);

  return (
    <div className="two panel-pair" style={{ marginTop: "0.9rem" }}>
      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="weather-panel">
        <div className="kicker">Onsite weather</div>
        <h3 id="weather-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
          Weather
        </h3>
        <p className="muted" style={{ marginTop: 0 }}>
          {propertyName} · {station}
          {live ? "" : " · sample until FieldData is linked"}
        </p>
        {weatherError ? (
          <p className="muted" role="alert">
            {weatherError}
          </p>
        ) : null}
        {weather.length === 0 ? (
          weatherError ? null : <p className="muted">No current readings for this property yet.</p>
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

      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="devices-panel">
        <div className="kicker">Apple Home</div>
        <h3 id="devices-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
          Devices
        </h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Status and alerts only. Lock codes and camera feeds stay off this folio.
        </p>
        {deviceError ? (
          <p className="muted" role="alert">
            {deviceError}
          </p>
        ) : null}
        <div className="stack">
          {devices.map((device) => (
            <article key={device.id} className="consent">
              <div className="meta-row">
                <strong>{device.accessory}</strong>
                <span className={device.reachable === false ? "badge badge-warn" : "badge badge-ok"}>
                  {device.reachable === false ? "Offline" : "Reachable"}
                </span>
              </div>
              <div className="muted">
                {device.room || "Unassigned"} · {device.device_type}
              </div>
            </article>
          ))}
        </div>
        {alerts.length ? (
          <div className="stack" style={{ marginTop: "0.7rem" }}>
            <div className="kicker">Alerts</div>
            {alerts.map((alert) => (
              <div key={alert.device_id} className="meta-row">
                <span>{alert.accessory}</span>
                <span className="badge badge-warn">{alert.reasons.join(", ")}</span>
              </div>
            ))}
          </div>
        ) : deviceError ? null : (
          <p className="muted">No device alerts.</p>
        )}
      </section>
    </div>
  );
}
