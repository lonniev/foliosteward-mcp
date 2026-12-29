import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import {
  listDeviceAlerts,
  listDevices,
  propertyWeather,
  type LiveAlert,
  type LiveDevice,
  type WeatherReading,
} from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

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

  const weather: WeatherReading[] = weatherLoad.data?.readings ?? [];
  const station = weatherLoad.data?.station ?? "FieldData";
  const devices: LiveDevice[] = deviceLoad.data?.devices ?? [];
  const alerts: LiveAlert[] = deviceLoad.data?.alerts ?? [];
  const weatherKind = folioKind(weatherLoad.data != null, weatherLoad.failed, weatherLoad.loading, weather.length);
  const deviceKind = folioKind(deviceLoad.data != null, deviceLoad.failed, deviceLoad.loading, devices.length);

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

      <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="devices-panel">
        <div className="kicker">Apple Home</div>
        <h3 id="devices-panel" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
          Devices
        </h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Status and alerts only. Lock codes and camera feeds stay off this folio.
        </p>
        <FolioSource kind={deviceKind} noun="device list" />
        {deviceLoad.failed ? <FolioNotice fault={deviceLoad.fault} onRetry={deviceLoad.retry} scene="coach" /> : null}
        {deviceLoad.failed ? null : devices.length === 0 && deviceLoad.data ? (
          <EmptyState scene="coach" scale="panel" title="No devices on this property yet." />
        ) : (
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
        )}
        {deviceLoad.failed ? null : alerts.length ? (
          <div className="stack" style={{ marginTop: "0.7rem" }}>
            <div className="kicker">Alerts</div>
            {alerts.map((alert) => (
              <div key={alert.device_id} className="meta-row">
                <span>{alert.accessory}</span>
                <span className="badge badge-warn">{alert.reasons.join(", ")}</span>
              </div>
            ))}
          </div>
        ) : deviceLoad.data ? (
          <p className="muted">No device alerts.</p>
        ) : null}
      </section>
    </div>
  );
}
