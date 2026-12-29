import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import {
  listDeviceAlerts,
  listDevices,
  propertyWeather,
  type LiveAlert,
  type LiveDevice,
  type WeatherReading,
} from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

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
  const weatherLoad = useFolioLoad(live, propertyId, async () => {
    const answer = await propertyWeather(propertyId);
    return {
      readings: answer.readings ?? [],
      station: answer.station?.name ?? "FieldData",
    };
  });
  const deviceLoad = useFolioLoad(live, propertyId, async () => {
    const [devicePage, alertPage] = await Promise.all([listDevices(propertyId), listDeviceAlerts(propertyId)]);
    return { devices: devicePage.rows, alerts: alertPage.rows };
  });

  const weather = weatherLoad.data?.readings ?? SAMPLE_WEATHER;
  const station = weatherLoad.data?.station ?? "Sample mast";
  const devices = deviceLoad.data?.devices ?? SAMPLE_DEVICES;
  const alerts = deviceLoad.data?.alerts ?? SAMPLE_ALERTS;
  const weatherKind = folioKind(live, weatherLoad.data != null, weatherLoad.failed, weatherLoad.loading);
  const deviceKind = folioKind(live, deviceLoad.data != null, deviceLoad.failed, deviceLoad.loading);

  return (
    <div className="two panel-pair" style={{ marginTop: "0.9rem" }}>
      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="weather-panel">
        <div className="kicker">Onsite weather</div>
        <h3 id="weather-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
          Weather
        </h3>
        <p className="muted" style={{ marginTop: 0 }}>
          {propertyName} · {station}
        </p>
        <FolioSource kind={weatherKind} noun="weather" />
        {weatherLoad.failed ? <FolioNotice fault={weatherLoad.fault} onRetry={weatherLoad.retry} /> : null}
        {weather.length === 0 ? (
          weatherLoad.failed ? null : <p className="muted">No current readings for this property yet.</p>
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
        <FolioSource kind={deviceKind} noun="device list" />
        {deviceLoad.failed ? <FolioNotice fault={deviceLoad.fault} onRetry={deviceLoad.retry} /> : null}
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
        ) : deviceLoad.failed ? null : (
          <p className="muted">No device alerts.</p>
        )}
      </section>
    </div>
  );
}
