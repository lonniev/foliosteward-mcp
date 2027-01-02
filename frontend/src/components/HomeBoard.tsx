import type { CSSProperties } from "react";
import { useUnits } from "@tollbooth-dpyc/web/react";
import {
  BatteryLow, Blinds, DoorClosed, DoorOpen, Droplets, ExternalLink, Fan, Flame, Lightbulb, LightbulbOff, PersonStanding, Power, Radio,
  Router, Siren, Thermometer, Waves, WifiOff, Wind, type LucideIcon,
} from "lucide-react";
import { agoText } from "../lib/homeHealth.ts";
import { houseTiles, roomBoards, silentDevices, type BoardIcon, type RoomBoard } from "../lib/homeBoard.ts";
import { HOMEDATA_HOME_URL } from "../lib/homedata.ts";
import type { ResidenceStatus } from "../lib/mcp.ts";
import { seenAt } from "../lib/places.ts";

const ICONS: Record<BoardIcon, LucideIcon> = {
  temperature: Thermometer, humidity: Droplets, online: Radio, light: Lightbulb, "light-off": LightbulbOff, door: DoorClosed,
  "door-open": DoorOpen, motion: PersonStanding, leak: Waves, smoke: Siren, power: Power, fan: Fan, air: Wind, shade: Blinds, device: Router,
};

function Room({ room }: { room: RoomBoard }) {
  return (
    <section className="hm-room" aria-label={room.name}>
      <header className="hm-room-head">
        <h4>{room.name}</h4>
        {room.temperature ? <span className="num hm-room-temp">{room.temperature}</span> : null}
      </header>
      {room.climate || room.humidity ? (
        <p className="muted hm-climate">
          {room.climate ? (
            <span className={room.climate.heating ? "is-heating" : undefined}>
              {room.climate.heating ? <Flame size={14} aria-hidden="true" /> : null}{room.climate.text}
            </span>
          ) : null}
          {room.humidity ? <span><Droplets size={14} aria-hidden="true" />{room.humidity}</span> : null}
        </p>
      ) : null}
      {room.devices.length ? <ul>
        {room.devices.map((device, i) => {
          const Icon = ICONS[device.icon];
          return (
            <li key={`${device.name}-${i}`} className={device.alert ? "is-alert" : device.active ? "is-active" : undefined}>
              <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
              <span className="hm-device">{device.name}</span>
              {device.lowBattery ? <BatteryLow size={16} className="hm-battery" role="img" aria-label="Low battery" /> : null}
              {device.text ? <span className="hm-state">{device.text}</span> : null}
            </li>
          );
        })}
      </ul> : null}
    </section>
  );
}

/** One linked home: the house at a glance, what does not answer, then each room and what its devices read. */
export function HomeBoard({ home }: { home: ResidenceStatus }) {
  const units = useUnits();
  const { summary } = home;
  const rooms = roomBoards(summary, units);
  const silent = silentDevices(summary);
  const live = home.publishing === "live";
  const tiles = summary ? houseTiles(summary, units) : [];
  return (
    <section className="wx hm" aria-label={home.label || home.home || "Residence"}>
      <header className="wx-head">
        <div>
          <h3 className="display wx-place">{home.label || home.home || "Residence"}</h3>
          <p className="muted wx-source hm-heard">
            <span className={live ? "badge badge-ok" : "badge badge-warn"}>
              {home.publishing_label || (live ? "Live" : home.publishing === "late" ? "Stale" : "Silent")}
            </span>
            {home.last_snapshot_at ? (
              <span title={seenAt(home.last_snapshot_at)}>Heard {agoText(home.last_snapshot_at)}</span>
            ) : "No snapshot yet."}
          </p>
        </div>
        <a className="chip chip-accent" href={HOMEDATA_HOME_URL} target="_blank" rel="noopener noreferrer">
          Open in HomeData <ExternalLink size={14} aria-hidden="true" />
        </a>
      </header>

      {summary ? (
        <dl className="hm-tiles" style={{ "--across": tiles.length > 4 ? Math.ceil(tiles.length / 2) : tiles.length } as CSSProperties}>
          {tiles.map((tile) => {
            const Icon = ICONS[tile.icon];
            return (
              <div key={tile.key} className={`wx-tile${tile.alert ? " is-alert" : ""}`}>
                <dt><Icon size={16} strokeWidth={1.6} aria-hidden="true" /> {tile.label}</dt>
                <dd>
                  <span className={/\d/.test(tile.value) ? "num wx-value" : "wx-value"}>{tile.value}</span>
                  {tile.note ? <span className="muted wx-note">{tile.note}</span> : null}
                  {tile.level != null ? <span className="wx-level" aria-hidden="true"><span style={{ width: `${tile.level * 100}%` }} /></span> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : home.error ? <p className="muted wx-source">{home.error}</p> : null}

      {silent.named.length ? (
        <section className="hm-silent" aria-label="Not answering">
          <h4><WifiOff size={16} strokeWidth={1.6} aria-hidden="true" /> Not answering</h4>
          <ul>
            {silent.named.map((device, i) => (
              <li key={`${device.room}-${device.name}-${i}`}>{device.name} <span className="muted">{device.room}</span></li>
            ))}
            {silent.others ? <li className="muted">and {silent.others} more</li> : null}
          </ul>
        </section>
      ) : null}

      {rooms.length ? <div className="hm-rooms">{rooms.map((room) => <Room key={room.name} room={room} />)}</div> : null}
    </section>
  );
}
