import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { AssetCalendar } from "./AssetCalendar.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { LocationMap } from "./LocationMap.tsx";
import { PersonKeys } from "./PersonKeys.tsx";
import { PersonFace } from "./PersonFace.tsx";
import { CardRows, SpreadCard, useSpreadCard, type Card } from "./SpreadCard.tsx";
import { careAhead, dueText, eventsOn, longDay, monthDays, monthOf, nextEvent, sentence, shortDay, todayIso, type AssetEvent } from "../lib/assetCalendar.ts";
import { agoText } from "../lib/homeHealth.ts";
import {
  everyPage, folioFailureMessage, listAssets, listBookings, listProperties, listSops, listTasks, shareMyLocation, type LivePerson,
} from "../lib/mcp.ts";
import { personStays, personWork, placeNames } from "../lib/personCalendar.ts";
import { localTimeZone } from "../lib/schedule.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";

const CALENDAR_TOOLS = ["list_bookings", "list_tasks", "list_sops", "list_assets", "list_properties"];

function readPosition(): Promise<GeolocationPosition> {
  return new Promise((done, failed) => {
    if (!navigator.geolocation) failed(new Error("This device cannot give its location."));
    else navigator.geolocation.getCurrentPosition(done, () => failed(new Error("Your device did not give its location.")), { enableHighAccuracy: true, timeout: 20_000 });
  });
}

/** One person as a magazine spread: their name, place and contacts beside their portrait and month. */
export function PersonSpread({
  person,
  name,
  role,
  picture,
  recordOpen,
  onRecord,
  onLocation,
}: {
  person: LivePerson;
  name: string;
  role: string;
  picture: string;
  recordOpen: boolean;
  onRecord: () => void;
  onLocation: () => void;
}) {
  const { session } = useAppShell();
  const prices = usePriceSignals();
  const officeId = person.office_id;

  // The calendar is the whole office's, kept for the visit, so turning to the next person reads nothing again.
  const today = todayIso();
  const [month, setMonth] = useState(monthOf(today));
  const [asked, setAsked] = useState(false);
  const mayRead = session.signedIn && prices.ready && (asked || CALENDAR_TOOLS.every((tool) => prices.mayAutoCall(tool)));
  const past = month < monthOf(today);
  const timezone = localTimeZone();
  const aheadLoad = useFolioLoad(mayRead, `${officeId}:stays:${monthOf(today)}`, () =>
    everyPage((offset) => listBookings(officeId, { starts_on: `${monthOf(today)}-01`, timezone, limit: 100, offset })), "The calendar could not be read.");
  const pastLoad = useFolioLoad(mayRead && past, `${officeId}:stays-in:${month}`, async () => {
    const { first, last } = monthDays(month);
    return { month, rows: await everyPage((offset) => listBookings(officeId, { starts_on: first, ends_on: last, timezone, limit: 100, offset })) };
  }, "The calendar could not be read.");
  const workLoad = useFolioLoad(mayRead, `${officeId}:work`, async () => {
    const [tasks, sops] = await Promise.all([
      everyPage((offset) => listTasks(officeId, { limit: 100, offset })),
      everyPage((offset) => listSops(officeId, { limit: 100, offset })),
    ]);
    return { tasks, sops };
  }, "Tasks could not be read.");
  // Only for the names of places. Without them a stay is called by its kind.
  const placesLoad = useFolioLoad(mayRead, `${officeId}:place-names`, async () => {
    const [assets, properties] = await Promise.all([
      everyPage((offset) => listAssets(officeId, { limit: 100, offset })),
      everyPage((offset) => listProperties(officeId, { limit: 100, offset })),
    ]);
    return placeNames(officeId, assets, properties);
  });

  const places = placesLoad.data ?? {};
  const work = personWork(workLoad.data?.tasks ?? [], workLoad.data?.sops ?? [], person);
  const stays = personStays(aheadLoad.data ?? [], person, places);
  const pastRows = pastLoad.data?.month === month ? pastLoad.data.rows : null;
  const events = [...(past ? personStays(pastRows ?? [], person, places) : stays), ...work];
  const staysLoad = past ? pastLoad : aheadLoad;
  const known = (past ? pastRows != null : aheadLoad.data != null) && workLoad.data != null;
  const failed = staysLoad.failed ? staysLoad : workLoad.failed ? workLoad : null;
  const next = nextEvent(stays, today);
  const nextWork = careAhead(work, today)[0];

  const { open, show, close } = useSpreadCard<"place" | "day">();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const isMe = Boolean(person.npub) && person.npub === session.npub;
  const seen = person.location ? agoText(person.location.located_at) : "";

  async function share(on: boolean) {
    setBusy(true);
    setProblem("");
    try {
      const at = on ? (await readPosition()).coords : null;
      await shareMyLocation(officeId, at && { lat: at.latitude, lon: at.longitude, accuracy_m: at.accuracy });
      onLocation();
    } catch (err) {
      setProblem(folioFailureMessage(err, err instanceof Error ? err.message : "Your location could not be shared."));
    } finally {
      setBusy(false);
    }
  }

  function eventRows(event: AssetEvent): [string, ReactNode][] {
    return [
      ...(event.kind === event.title ? [] : [["Kind", event.kind] as [string, ReactNode]]),
      ...(event.pending ? [["Status", "Requested"] as [string, ReactNode]] : []),
      ...(event.start === event.end ? [] : [["From", shortDay(event.start)], ["Until", shortDay(event.end)]] as [string, ReactNode][]),
    ];
  }

  function card(): Card | null {
    if (!open) return null;
    if (open.id === "place") {
      const at = person.location;
      return {
        title: "Last known location",
        note: at ? [sentence(seen), at.accuracy_m ? `within ${at.accuracy_m} m` : ""].filter(Boolean).join(", ") : "Your office sees only the last place you share.",
        body: (
          <>
            {at ? <LocationMap lat={at.lat} lon={at.lon} outline={null} label={`${name} on the map, ${seen}`} /> : null}
            {at ? <CardRows rows={[["Position", `${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}`]]} /> : null}
            {isMe ? (
              <>
                <button type="button" className="spread-action" disabled={busy} onClick={() => void share(true)}>
                  {busy ? "One moment…" : at ? "Update my location" : "Share my location"}
                </button>
                {at ? <button type="button" className="spread-text-button" disabled={busy} onClick={() => void share(false)}>Stop sharing</button> : null}
              </>
            ) : null}
            {problem ? <p role="alert" className="spread-card-note">{problem}</p> : null}
          </>
        ),
      };
    }
    const on = eventsOn(events, open.day);
    if (!on.length) {
      return {
        title: longDay(open.day),
        note: known ? "Nothing is planned." : failed ? "The calendar could not be read, so this day may not be free." : mayRead ? "Reading the calendar…" : "The calendar has not been read yet.",
        body: mayRead ? null : <button type="button" className="spread-action" onClick={() => setAsked(true)}>Show the calendar</button>,
      };
    }
    const [first, ...others] = on;
    return {
      title: first.title,
      note: longDay(open.day),
      rows: eventRows(first),
      body: others.map((event) => (
        <section key={event.id} className="spread-also">
          <h4>{event.title}</h4>
          <CardRows rows={eventRows(event)} />
        </section>
      )),
    };
  }
  const shown = card();
  const teams = person.teams.map(sentence).filter((label) => label !== role).join(", ");

  function caption(event: AssetEvent, line: string) {
    return (
      <button
        type="button"
        className="spread-touch"
        onClick={() => {
          const iso = event.start < today && event.end >= today ? today : event.start;
          setMonth(monthOf(iso));
          show("day", iso);
        }}
      >
        <em className="spread-line">{event.title}</em>
        <span className="spread-quiet">{line}</span>
      </button>
    );
  }

  return (
    <article className="spread is-person" aria-label={name}>
      <section className="spread-sheet" aria-label="About this person">
        <div className="spread-title">
          <div className="spread-name"><h2>{name}</h2></div>
          <hr />
          {person.location || isMe ? (
            <button type="button" className="spread-place spread-touch is-rest" onClick={() => show("place")}>
              <span className="spread-line">{person.location ? `Last known location, ${seen}` : "Share my location"}</span>
            </button>
          ) : null}
        </div>

        <div className="spread-panel">
          <div className="spread-verdict">
            <span className="spread-headline">{role}</span>
            {teams ? <span className="spread-quiet">{teams}</span> : null}
          </div>
          {person.phone ? <Contact label="Phone" href={`tel:${person.phone}`} value={person.phone} /> : null}
          {person.email ? <Contact label="Email" href={`mailto:${person.email}`} value={person.email} /> : null}
          {person.npub || person.nip05 ? <PersonKeys nip05={person.nip05} npub={person.npub} /> : (
            <div className="spread-reading">
              <span className="spread-quiet">Sign-in</span>
              <span className="spread-line">None</span>
            </div>
          )}
        </div>

        <button type="button" className="spread-text-button is-linked" aria-expanded={recordOpen} onClick={onRecord}>
          {recordOpen ? "Close the full record" : "Open the full record"}
        </button>
      </section>

      <section className="spread-plate" aria-label={`Calendar for ${name}`}>
        <div className="spread-photo">
          <PersonFace src={picture} npub={person.npub} name={name} />
          <AssetCalendar month={month} today={today} events={events} known={known} onMonth={setMonth} onDay={(iso) => show("day", iso)} />
        </div>
        <div className="spread-caption">
          {next ? caption(next, `${next.start > today ? "Next" : next.start === next.end ? "Today" : "Now"}, ${longDay(next.start)}${next.start === next.end ? "" : ` to ${longDay(next.end)}`}`) : (
            <p>
              <em>{known ? nextWork ? "No stays ahead" : "Nothing planned ahead" : mayRead && !failed ? "Reading the calendar…" : "The calendar"}</em>
            </p>
          )}
          {session.signedIn && prices.ready && !mayRead && !known ? (
            <button type="button" className="spread-text-button is-linked" onClick={() => setAsked(true)}>Show stays and tasks</button>
          ) : null}
          {failed ? <FolioNotice fault={failed.fault} message={failed.message} onRetry={failed.retry} /> : null}
          {nextWork ? caption(nextWork, `${nextWork.kind}, ${dueText(nextWork, today)}`) : null}
        </div>
        {shown && open ? <SpreadCard key={`${open.id}:${open.day}`} card={shown} onClose={close} /> : null}
      </section>
    </article>
  );
}

function Contact({ label, href, value }: { label: string; href: string; value: string }) {
  return (
    <a className="spread-reading spread-touch" href={href}>
      <span className="spread-quiet">{label}</span>
      <span className="spread-line">{value}</span>
    </a>
  );
}

/** The spread, and the full record beneath it when it is asked for. */
export function PersonSpotlight({ record, ...spread }: Omit<Parameters<typeof PersonSpread>[0], "recordOpen" | "onRecord"> & { record: (close: () => void) => ReactNode }) {
  const [recordOpen, setRecordOpen] = useState(false);
  const below = useRef<HTMLDivElement>(null);
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  useEffect(() => {
    if (recordOpen) below.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [recordOpen]);
  return (
    <section className="spotlight-spread stack" aria-label="Spotlight">
      <PersonSpread {...spread} recordOpen={recordOpen} onRecord={() => setRecordOpen((open) => !open)} />
      {recordOpen ? <div ref={below} className="spread-record stack">{record(() => setRecordOpen(false))}</div> : null}
    </section>
  );
}
