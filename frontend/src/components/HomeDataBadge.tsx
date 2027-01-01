import { useAppShell } from "@tollbooth-dpyc/web/react";
import { propertyHomeStatus } from "../lib/mcp.ts";
import { homeProblem, homeSensorText, seenAt } from "../lib/places.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

const STATE_LABEL = { live: "HomeData live", quiet: "HomeData quiet", silent: "HomeData silent" } as const;

/** The office's HomeData home on this property, lit while its agent is publishing. */
export function HomeDataBadge({ propertyId }: { propertyId: string }) {
  const { session } = useAppShell();
  const load = useFolioLoad(session.signedIn, `home-badge:${propertyId}`, () => propertyHomeStatus(propertyId));
  const home = load.data;
  if (!home?.linked || !home.presence) return null;
  const { presence, summary } = home;
  return (
    <div className={`home-badge home-${presence.state}`} aria-label="HomeData home">
      <div className="meta-row">
        <span className={presence.state === "live" ? "badge badge-ok" : "badge badge-warn"}>
          <span className="home-light" aria-hidden="true" />
          {STATE_LABEL[presence.state]}
        </span>
        <span className="muted">{presence.last_seen ? `Last seen ${seenAt(presence.last_seen)}` : presence.note || "No snapshots yet."}</span>
      </div>
      {summary ? (
        <>
          <p className="home-counts">
            {summary.devices} devices · {summary.reachable} reachable
            {summary.unreachable ? ` · ${summary.unreachable} offline` : ""}
            {summary.low_battery ? ` · ${summary.low_battery} low battery` : ""}
          </p>
          <ul className="home-sensors">
            {summary.sensors.map((sensor) => (
              <li key={sensor.kind} className="chip">
                {homeSensorText(sensor)}
              </li>
            ))}
          </ul>
        </>
      ) : home.summary_error ? (
        <p className="muted home-counts">{homeProblem(home.summary_error, home.summary_message)}</p>
      ) : null}
    </div>
  );
}
