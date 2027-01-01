import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatHumidity, formatTemperatureRange } from "@tollbooth-dpyc/web";
import { useAppShell, useUnits } from "@tollbooth-dpyc/web/react";
import { AssetCalendar } from "./AssetCalendar.tsx";
import { BookAssetDialog } from "./BookAssetDialog.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import {
  bookingEvents,
  careAhead,
  careEvents,
  doneCare,
  eventsOn,
  longDay,
  monthDays,
  monthOf,
  nextEvent,
  renewalEvents,
  todayIso,
  type AssetEvent,
  type Upkeep,
} from "../lib/assetCalendar.ts";
import { hazardText, readHome, safetyText, weatherSeen, agoText, type HealthTone } from "../lib/homeHealth.ts";
import {
  folioFailureMessage,
  folioRecordRef,
  folioSubjectRef,
  listBookings,
  listDocuments,
  listPolicies,
  listServiceRecords,
  listSops,
  listWorkOrders,
  propertyWeather,
  residenceStatus,
  type LiveDocument,
  type Page,
} from "../lib/mcp.ts";
import { usd } from "../lib/money.ts";
import { goodEarthPlotUrl } from "../lib/goodearth.ts";
import { loadDisplayPhoto } from "../lib/propertyPhoto.ts";
import { placeText } from "../lib/places.ts";
import { localTimeZone, parseIsoDate } from "../lib/schedule.ts";
import { tagKey } from "../lib/tags.ts";
import type { TrophyItem } from "../lib/trophy.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { downloadVaultFile, isPreviewable } from "../lib/vault.ts";
import { weatherFacts } from "../lib/weatherFacts.ts";

const HOLD_MS = 550;
const HOLD_SLIP_PX = 10;

type CardId = "health" | "outdoors" | "indoors" | "safety" | "devices" | "value" | "place" | "day" | "care" | "attached" | "insurance";

interface Card {
  title: string;
  note?: ReactNode;
  rows?: [string, ReactNode][];
  body?: ReactNode;
}

async function everyPage<T>(read: (offset: number) => Promise<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const page = await read(rows.length);
    rows.push(...page.rows);
    if (page.rows.length === 0 || rows.length >= page.total) return rows;
  }
}

function asOfText(value: string | undefined): string {
  if (!value) return "";
  if (!/^\d{4}-\d{2}/.test(value)) return value;
  return parseIsoDate(value.length === 7 ? `${value}-01` : value).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function shortDay(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

/** A day, with its year once it is more than half a year away. */
function dayAndYear(iso: string, today: string): string {
  const days = Math.abs(parseIsoDate(iso).getTime() - parseIsoDate(today).getTime()) / 86_400_000;
  return days < 183 ? shortDay(iso) : `${shortDay(iso)}, ${iso.slice(0, 4)}`;
}

function doneText(item: Upkeep, today: string): string {
  return item.recorded ? dayAndYear(item.day, today) : `Done, due ${dayAndYear(item.day, today)}`;
}

function dueText(event: AssetEvent, today: string): string {
  if (event.end < today) return `was due ${dayAndYear(event.end, today)}`;
  return event.start <= today ? "today" : dayAndYear(event.start, today);
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function newestFirst(a: LiveDocument, b: LiveDocument): number {
  return (b.created_at || b.updated_at || "").localeCompare(a.created_at || a.updated_at || "");
}

function Pencil() {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 17 17">
      <path d="M1.5 15.5l1-4L12 2l3 3-9.5 9.5z" />
    </svg>
  );
}

/** The asset's name. Press and hold it, or use the pencil, to rename. */
function SpreadName({ name, canEdit, onRename }: { name: string; canEdit: boolean; onRename: (name: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const editing = draft != null;

  useEffect(() => {
    if (!editing) return;
    input.current?.focus();
    input.current?.select();
  }, [editing]);
  useEffect(() => () => letGo(), []);

  function letGo() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  function edit() {
    letGo();
    setProblem("");
    setDraft(name);
  }
  function press(event: ReactPointerEvent) {
    if (!canEdit || event.button) return;
    letGo();
    hold.current = { timer: window.setTimeout(edit, HOLD_MS), x: event.clientX, y: event.clientY };
  }
  function slide(event: ReactPointerEvent) {
    if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > HOLD_SLIP_PX) letGo();
  }
  async function save() {
    const next = (draft ?? "").trim();
    if (!next || next === name) {
      setDraft(null);
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await onRename(next);
      setDraft(null);
    } catch (err) {
      setProblem(folioFailureMessage(err, "The name could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <form className="spread-rename" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label htmlFor="spread-name">Name of this asset</label>
        <input
          id="spread-name"
          ref={input}
          value={draft}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") setDraft(null); }}
        />
        <div>
          <button type="submit" className="spread-text-button is-strong" disabled={busy}>Save</button>
          <button type="button" className="spread-text-button" onClick={() => setDraft(null)} disabled={busy}>Cancel</button>
        </div>
        {problem ? <p role="alert">{problem}</p> : null}
      </form>
    );
  }
  return (
    <div className={`spread-name spread-touch${canEdit ? " can-edit" : ""}`}>
      <h2
        title={canEdit ? "Press and hold to rename" : undefined}
        onPointerDown={press}
        onPointerMove={slide}
        onPointerUp={letGo}
        onPointerLeave={letGo}
        onPointerCancel={letGo}
        onContextMenu={canEdit ? (event) => event.preventDefault() : undefined}
      >
        {name}
      </h2>
      {canEdit ? (
        <button type="button" className="spread-icon spread-more" aria-label="Rename this asset" onClick={edit}>
          <Pencil />
        </button>
      ) : null}
    </div>
  );
}

/** The filed document behind the value, newest first. */
function FiledDocument({ officeId, recordRef, category, empty }: { officeId: string; recordRef: string; category: string; empty: string }) {
  const load = useFolioLoad(true, `${recordRef}:filed:${category}`, async () => {
    const page = await listDocuments(officeId, { subject_ref: recordRef, category, limit: 50 });
    return [...page.rows].sort(newestFirst);
  });
  const [preview, setPreview] = useState<{ title: string; url: string; image: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const doc = load.data?.[0];
  const link = doc && !doc.r2_key && /^https?:\/\//i.test(doc.file_url || "") ? doc.file_url : "";

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function open(target: LiveDocument) {
    setBusy(true);
    setProblem("");
    try {
      const blob = await downloadVaultFile(target);
      const image = (blob.type || target.mime_type || "").startsWith("image/");
      // Shown as a picture or a PDF and nothing else, whatever the stored file claims to be.
      const file = image ? blob : new Blob([blob], { type: "application/pdf" });
      setPreview({ title: target.title || target.filename, url: URL.createObjectURL(file), image });
    } catch (err) {
      setProblem(folioFailureMessage(err, "The document could not be opened."));
    } finally {
      setBusy(false);
    }
  }

  if (load.failed) return <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />;
  if (!load.data) return <p className="spread-card-note">Looking for the document…</p>;
  if (!doc) return <p className="spread-card-note">{empty}</p>;
  const label = `Open ${doc.title || doc.filename}`;
  return (
    <>
      {link ? (
        <a className="spread-action" href={link} target="_blank" rel="noopener noreferrer">{label}</a>
      ) : isPreviewable(doc) ? (
        <button type="button" className="spread-action" onClick={() => void open(doc)} disabled={busy}>{busy ? "Opening…" : label}</button>
      ) : (
        <p className="spread-card-note">{doc.title || doc.filename} is on file. Open it from the Vault.</p>
      )}
      {problem ? <p role="alert" className="spread-card-note">{problem}</p> : null}
      {preview ? createPortal(
        <FolioDialog title={preview.title} wide onClose={() => setPreview(null)} storageKey="foliosteward:dialog-rect:spread-document">
          <div className="vault-preview">
            {preview.image ? <img src={preview.url} alt={preview.title} /> : <iframe title={preview.title} src={preview.url} />}
          </div>
        </FolioDialog>,
        document.body,
      ) : null}
    </>
  );
}

/** One asset as a magazine spread: its name, place, health and value beside its photo and month. */
export function AssetSpread({
  item,
  canManage,
  onOpen,
  recordOpen,
  onRecord,
  onRename,
  onSteward,
}: {
  item: TrophyItem;
  canManage: boolean;
  onOpen?: (item: TrophyItem) => void;
  recordOpen: boolean;
  onRecord: () => void;
  onRename: (name: string) => Promise<void>;
  onSteward: () => void;
}) {
  const { session } = useAppShell();
  const units = useUnits();
  const prices = usePriceSignals();
  const live = session.signedIn;
  const property = item.property;
  const subjectRef = folioSubjectRef(item.officeId, item.kind, item.id);

  const [photo, setPhoto] = useState(item.photo);
  useEffect(() => {
    if (!property) {
      setPhoto(item.photo);
      return;
    }
    let cancelled = false;
    void loadDisplayPhoto(property).then((src) => { if (!cancelled) setPhoto(src); });
    return () => { cancelled = true; };
  }, [property, item.photo]);

  // Weather and home. The keys are the full record's keys, so opening it reads nothing twice.
  const residence = Boolean(property) || item.category === "house" || item.tags.some((tag) => tagKey(tag) === "house");
  const weatherLoad = useFolioLoad(live && Boolean(property), `weather:${item.id}`, () => propertyWeather(item.id), "The weather could not be read.");
  const homeLoad = useFolioLoad(
    live && residence,
    `home:${item.id}`,
    () => residenceStatus(property ? { property_id: item.id } : { asset_id: item.id }),
    "HomeData could not be read.",
  );
  const home = readHome(homeLoad.data);
  const facts = weatherFacts(weatherLoad.data?.readings, units);
  const fact = (key: string) => facts.find((row) => row.key === key)?.value ?? "";
  const noStation = !property || /no FieldData station/i.test(weatherLoad.message) || (weatherLoad.data != null && facts.length === 0);
  const connectHome = homeLoad.failed && /connect homedata/i.test(homeLoad.message);
  const reading = (live && residence && homeLoad.loading) || (live && Boolean(property) && weatherLoad.loading);

  const verdict: { tone: HealthTone; title: string; line: string } = home
    ? home
    : homeLoad.failed
      ? {
          tone: "lost",
          title: "Out of touch",
          line: connectHome
            ? "HomeData is waiting for your approval"
            : homeLoad.fault === "unfunded" ? "Credits are needed to read the home" : "The home could not be read just now",
        }
      : reading
        ? { tone: "idle", title: "One moment", line: "Reading the home and the weather" }
        : !noStation && weatherLoad.failed
          ? { tone: "lost", title: "Out of touch", line: "The weather could not be read just now" }
          : !noStation
            ? { tone: "well", title: "Connected", line: "The weather station is reporting" }
            : { tone: "idle", title: "Not connected", line: residence ? "No weather station or home is linked" : "This asset has no sensors" };

  // The calendar. One read covers this month and everything ahead; an earlier month is read when it is turned to.
  const today = todayIso();
  const [month, setMonth] = useState(monthOf(today));
  const [asked, setAsked] = useState(false);
  const auto = ["list_bookings", "list_work_orders", "list_sops"].every((tool) => prices.mayAutoCall(tool));
  const mayRead = live && prices.ready && (auto || asked);
  const past = month < monthOf(today);
  const timezone = localTimeZone();
  const aheadLoad = useFolioLoad(mayRead, `${subjectRef}:ahead:${monthOf(today)}`, () =>
    everyPage((offset) => listBookings(item.officeId, {
      subject_ref: subjectRef, starts_on: `${monthOf(today)}-01`, timezone, limit: 100, offset,
    })), "The calendar could not be read.");
  const pastLoad = useFolioLoad(mayRead && past, `${subjectRef}:month:${month}`, async () => {
    const { first, last } = monthDays(month);
    const rows = await everyPage((offset) => listBookings(item.officeId, {
      subject_ref: subjectRef, starts_on: first, ends_on: last, timezone, limit: 100, offset,
    }));
    return { month, rows };
  }, "The calendar could not be read.");
  const careLoad = useFolioLoad(mayRead, `${subjectRef}:care`, async () => {
    const [orders, sops] = await Promise.all([
      everyPage((offset) => listWorkOrders(item.officeId, { limit: 100, offset })),
      everyPage((offset) => listSops(item.officeId, { subject_ref: subjectRef, limit: 100, offset })),
    ]);
    return { orders, sops };
  }, "Maintenance could not be read.");
  // Read on its own, so a service history with no price yet does not hide the rest of the calendar.
  const mayReadServices = mayRead && prices.mayAutoCall("list_service_records");
  const serviceLoad = useFolioLoad(mayReadServices, `${subjectRef}:services`, () =>
    everyPage((offset) => listServiceRecords(item.officeId, { subject_ref: subjectRef, limit: 100, offset })), "The service history could not be read.");

  // Insurance is its own read for the same reason. The policies come soonest to end first.
  const policyLoad = useFolioLoad(mayRead && prices.mayAutoCall("list_policies"), `${subjectRef}:policies`, () =>
    everyPage((offset) => listPolicies(item.officeId, { subject_ref: subjectRef, limit: 100, offset })), "The insurance could not be read.");
  const policies = policyLoad.data ?? [];
  const attached = item.attached ?? [];

  const subject = { ref: subjectRef, id: item.id, name: item.name, officeId: item.officeId };
  const care = [
    ...careEvents(careLoad.data?.orders ?? [], careLoad.data?.sops ?? [], subject),
    ...renewalEvents(item.asset),
  ];
  const ahead = [...bookingEvents(aheadLoad.data ?? []), ...care];
  const pastRows = pastLoad.data?.month === month ? pastLoad.data.rows : null;
  const events = past ? [...bookingEvents(pastRows ?? []), ...care] : ahead;
  const bookingsLoad = past ? pastLoad : aheadLoad;
  const known = (past ? pastRows != null : aheadLoad.data != null) && careLoad.data != null;
  const done = doneCare(careLoad.data?.orders ?? [], careLoad.data?.sops ?? [], subject, serviceLoad.data ?? []);
  const lastCare = done[0];
  const coming = careAhead(ahead, today);
  const nextCare = coming[0];
  // The strip names care on its right, so its left does not name the same thing again.
  const next = nextEvent(ahead.filter((event) => event.id !== nextCare?.id), today);

  const about = next
    ? [next.kind, next.pending ? "requested" : "", next.note].filter((text) => text && text !== next.title).join(", ")
    : "";

  // One card at a time; focus goes to it, and back to whatever opened it.
  const [open, setOpen] = useState<{ id: CardId; day: string } | null>(null);
  const [reserving, setReserving] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cardTitle = useRef<HTMLHeadingElement>(null);
  const cardBox = useRef<HTMLElement>(null);
  function show(id: CardId, day = "") {
    if (!open) opener.current = document.activeElement as HTMLElement | null;
    setOpen({ id, day });
  }
  function close() {
    setOpen(null);
    opener.current?.focus({ preventScroll: true });
  }
  const openKey = open ? `${open.id}:${open.day}` : "";
  useEffect(() => {
    if (!openKey) return;
    cardTitle.current?.focus({ preventScroll: true });
    cardBox.current?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  const listed = property ? property.estimated_value_usd ?? property.assessed_total : item.valueUsd;
  const estimated = property ? property.estimated_value_usd != null : true;
  const asOf = asOfText(property ? property.valuation_as_of : item.asset?.valuation_as_of);
  const source = (property ? property.valuation_source : item.asset?.valuation_source) || "";
  const valueLine = estimated
    ? ["Estimated value", asOf].filter(Boolean).join(", ")
    : ["Assessed value", property?.assessed_year].filter(Boolean).join(", ");
  const place = property ? [placeText(property.town), property.state].filter(Boolean).join(", ") || placeText(property.address) : "";
  const heard = home?.heardAt ? agoText(home.heardAt) : "";
  const homeNote = home ? (home.current ? heard && `Every room, heard from ${heard}` : `Last known${heard ? `, ${heard}` : ""}`) : "";
  const temperature = home?.temperature
    ? formatTemperatureRange(home.temperature.min, home.temperature.max, home.temperature.unit || "C", units)
    : "";
  const seen = weatherSeen(weatherLoad.data?.observed_at, weatherLoad.data?.readings);
  const outdoors = [fact("temperature") || fact("pressure") || fact("wind"), fact("conditions").toLowerCase()].filter(Boolean).join(", ");

  const rows: { id: CardId; label: string; value: string; faded?: boolean }[] = [];
  if (!noStation && (weatherLoad.data || weatherLoad.failed)) rows.push({ id: "outdoors", label: "Outdoors", value: outdoors || "Unknown" });
  if (home) {
    rows.push(
      { id: "indoors", label: "Indoors", value: temperature || "Unknown", faded: !home.current },
      { id: "safety", label: "Leaks and smoke", value: safetyText(home) },
      {
        id: "devices",
        label: "Devices answering",
        value: home.current && home.devices != null ? `${home.reachable} of ${home.devices}` : "Unknown",
      },
    );
  }

  if (attached.length) rows.push({ id: "attached", label: "Kept with it", value: attached.length === 1 ? attached[0].name : `${attached.length} implements` });
  if (policyLoad.failed) rows.push({ id: "insurance", label: "Insurance", value: "Unknown" });
  else if (policies.length) rows.push({ id: "insurance", label: "Insured until", value: dayAndYear(policies[0].expires_on, today) });

  function eventRows(event: AssetEvent): [string, ReactNode][] {
    return [
      ["Kind", event.kind],
      ...(event.pending ? [["Status", "Requested"] as [string, ReactNode]] : []),
      ...(event.start === event.end ? [] : [["From", shortDay(event.start)], ["Until", shortDay(event.end)]] as [string, ReactNode][]),
    ];
  }

  function dayCard(iso: string): Card {
    const on = eventsOn(events, iso);
    const reserve = (
      <button type="button" className="spread-action" onClick={() => { setOpen(null); setReserving(iso); }}>Reserve this day</button>
    );
    if (!on.length) {
      if (known) return { title: longDay(iso), note: `Nothing is planned. ${item.name} is free.`, body: iso >= today ? reserve : null };
      return {
        title: longDay(iso),
        note: bookingsLoad.failed || careLoad.failed
          ? "The calendar could not be read, so this day may not be free."
          : mayRead ? "Reading the calendar…" : "The calendar has not been read yet.",
        body: !mayRead ? <button type="button" className="spread-action" onClick={() => setAsked(true)}>Show the calendar</button> : null,
      };
    }
    const [first, ...others] = on;
    return {
      title: first.title,
      note: [longDay(iso), first.note].filter(Boolean).join(". "),
      rows: eventRows(first),
      body: others.length ? others.map((event) => (
        <section key={event.id} className="spread-also">
          <h4>{event.title}</h4>
          {event.note ? <p className="spread-card-note">{event.note}</p> : null}
          <CardRows rows={eventRows(event)} />
        </section>
      )) : null,
    };
  }

  function devicesCard(): Card {
    if (connectHome) {
      return { title: "Connect the home", note: "HomeData reads the home's sensors once you approve it.", body: <PeerConnect peer="homedata" onConnected={homeLoad.retry} /> };
    }
    if (homeLoad.failed) return { title: "Out of touch", body: <FolioNotice fault={homeLoad.fault} message={homeLoad.message} onRetry={homeLoad.retry} /> };
    if (!home) {
      if (reading) return { title: "One moment", note: "Reading the home and the weather." };
      return {
        title: noStation ? "Not connected" : "Connected",
        note: residence
          ? `${noStation ? "No weather station or home is linked yet." : "The weather station is reporting. No home is linked yet."}${canManage ? " Link one from the Steward lens." : " Ask your steward to link one."}`
          : "This asset has no sensors to read.",
        body: residence && canManage ? <button type="button" className="spread-action" onClick={onSteward}>Open the Steward lens</button> : null,
      };
    }
    return {
      title: verdict.title,
      note: verdict.line,
      rows: [
        ["Answering", home.current && home.devices != null ? `${home.reachable} of ${home.devices}` : "Unknown"],
        ["Batteries", !home.current || home.lowBattery == null ? "Unknown" : home.lowBattery ? `${home.lowBattery} low` : "None low"],
        ...home.attention.map((row): [string, ReactNode] => [
          row.name,
          row.flags.map((flag) => (/unreach/i.test(flag) ? "Quiet" : /batter/i.test(flag) ? "Low battery" : flag)).join(", ") || "Needs a look",
        ]),
      ],
      body: <button type="button" className="spread-text-button" onClick={homeLoad.retry} disabled={homeLoad.fetching}>{homeLoad.fetching ? "Reading…" : "Read again"}</button>,
    };
  }

  function card(): Card | null {
    if (!open) return null;
    if (open.id === "day") return dayCard(open.day);
    if (open.id === "care") {
      return {
        title: "Upkeep",
        body: (
          <>
            {done.length ? <section className="spread-also"><h4>Done</h4><CardRows rows={done.slice(0, 4).map((row) => [row.title, doneText(row, today)])} /></section> : null}
            {coming.length ? <section className="spread-also"><h4>Ahead</h4><CardRows rows={coming.slice(0, 4).map((row) => [row.title, sentence(dueText(row, today))])} /></section> : null}
          </>
        ),
      };
    }
    if (open.id === "health" || open.id === "devices") {
      return !home && !homeLoad.failed && !noStation && weatherLoad.failed
        ? { title: "Out of touch", body: <FolioNotice fault={weatherLoad.fault} message={weatherLoad.message} onRetry={weatherLoad.retry} /> }
        : devicesCard();
    }
    if (open.id === "outdoors") {
      if (weatherLoad.failed) return { title: "Outdoors", body: <FolioNotice fault={weatherLoad.fault} message={weatherLoad.message} onRetry={weatherLoad.retry} /> };
      return {
        title: "Outdoors",
        note: [weatherLoad.data?.station?.name, seen && agoText(seen)].filter(Boolean).join(", "),
        rows: facts.map((row) => [row.label, row.value]),
      };
    }
    if (open.id === "indoors") {
      return {
        title: "Indoors",
        note: homeNote,
        rows: [
          ["Temperature", temperature || "Unknown"],
          ["Humidity", home?.humidity
            ? home.humidity.min === home.humidity.max
              ? formatHumidity(home.humidity.min)
              : `${formatHumidity(home.humidity.min)} to ${formatHumidity(home.humidity.max)}`
            : "Unknown"],
        ],
      };
    }
    if (open.id === "safety" && home) {
      return {
        title: home.tone === "alert" ? home.title : "Safety",
        note: home.tone === "alert" ? home.line : home.current ? homeNote : "These sensors cannot be read right now.",
        rows: [
          ["Leaks", hazardText(home, home.leak, "Dry")],
          ["Smoke", hazardText(home, home.smoke, "Clear")],
          ["Carbon monoxide", hazardText(home, home.carbonMonoxide, "Clear")],
        ],
      };
    }
    if (open.id === "attached") {
      return {
        title: "Kept with it",
        body: attached.map((one) => (
          <button key={one.id} type="button" className="spread-action" onClick={() => onOpen?.(one)}>{one.name}</button>
        )),
      };
    }
    if (open.id === "insurance") {
      if (policyLoad.failed) return { title: "Insurance", body: <FolioNotice fault={policyLoad.fault} message={policyLoad.message} onRetry={policyLoad.retry} /> };
      return {
        title: "Insurance",
        body: policies.map((row) => (
          <section key={row.id} className="spread-also">
            <h4>{row.carrier}</h4>
            <CardRows
              rows={[
                ["Cover", sentence(row.coverage.replaceAll("_", " "))],
                ["Policy", row.policy_number],
                ["Ends", dayAndYear(row.expires_on, today)],
                ...(row.premium_usd != null ? [["Premium", usd(row.premium_usd)] as [string, ReactNode]] : []),
                ...(row.vendor_name ? [["Call", row.vendor_name] as [string, ReactNode]] : []),
              ]}
            />
          </section>
        )),
      };
    }
    if (open.id === "place" && property) {
      return {
        title: place,
        note: property.location ? "No GoodEarth plot is linked yet." : "Not on the map yet.",
        rows: [
          ...(property.address ? [["Address", placeText(property.address)] as [string, ReactNode]] : []),
          ...(property.county ? [["County", placeText(property.county)] as [string, ReactNode]] : []),
        ],
      };
    }
    if (open.id === "value") {
      const money = (label: string, value: number | null | undefined): [string, ReactNode][] => (value != null ? [[label, usd(value)]] : []);
      return {
        title: property ? "Tax assessment" : "Value",
        note: property
          ? [placeText(property.town), property.assessed_year ? `${property.assessed_year} Grand List` : ""].filter(Boolean).join(", ")
          : valueLine,
        rows: [
          ...money("Land", property?.assessed_land),
          ...money("Buildings", property?.assessed_improvements),
          ...money("Assessed total", property?.assessed_total),
          ...(estimated ? money("Estimated value", listed) : []),
          ...(source ? [["Source", source] as [string, ReactNode]] : []),
          ...(item.asset?.purchased_on ? [["Bought", `${shortDay(item.asset.purchased_on)}, ${item.asset.purchased_on.slice(0, 4)}`] as [string, ReactNode]] : []),
          ...money("Paid", item.asset?.purchase_price_usd),
          ...(item.asset?.seller_name ? [["From", item.asset.seller_name] as [string, ReactNode]] : []),
        ],
        body: (
          <FiledDocument
            officeId={item.officeId}
            recordRef={folioRecordRef(item.officeId, item.kind, item.id)}
            category={property ? "tax" : "appraisal"}
            empty={property ? "No tax document is filed on this residence yet." : "No appraisal is filed on this asset yet."}
          />
        ),
      };
    }
    return null;
  }
  const shown = card();

  return (
    <article className="spread" aria-label={item.name}>
      <section className="spread-sheet" aria-label="About this asset">
        <div className="spread-title">
          <SpreadName name={item.name} canEdit={canManage} onRename={onRename} />
          <hr />
          {place && property?.goodearth_plot_id ? (
            <a className="spread-place spread-touch is-rest" href={goodEarthPlotUrl(property.goodearth_plot_id)} target="_blank" rel="noopener noreferrer" aria-label={`${place}. Opens its GoodEarth plot in a new tab`}>
              <span className="spread-line">{place}</span>
              <svg className="spread-more" aria-hidden="true" width="11" height="11" viewBox="0 0 11 11"><path d="M1 10L10 1M3 1h7v7" /></svg>
            </a>
          ) : place ? (
            <button type="button" className="spread-place spread-touch is-rest" onClick={() => show("place")}>
              <span className="spread-line">{place}</span>
            </button>
          ) : null}
        </div>

        <div className="spread-panel">
          <button type="button" className="spread-verdict spread-touch" onClick={() => show(verdict.tone === "alert" ? "safety" : "health")}>
            <span className="spread-headline">
              <span aria-hidden="true" className={`spread-dot is-${verdict.tone}`} />
              <span className="spread-line">{verdict.title}</span>
            </span>
            <span className="spread-quiet">{verdict.line}</span>
          </button>
          {rows.map((row) => (
            <button key={row.id} type="button" className={`spread-reading spread-touch${row.faded ? " is-faded" : ""}`} onClick={() => show(row.id)}>
              <span className="spread-quiet">{row.label}</span>
              <span className="spread-line">{row.value}</span>
            </button>
          ))}
        </div>

        <button type="button" className="spread-value spread-touch is-rest" onClick={() => show("value")}>
          {listed != null ? <span className="spread-line">{usd(listed)}</span> : null}
          <span>{listed != null ? valueLine : "Value not recorded"}</span>
        </button>
        <button type="button" className="spread-text-button is-linked" aria-expanded={recordOpen} onClick={onRecord}>
          {recordOpen ? "Close the full record" : "Open the full record"}
        </button>
      </section>

      <section className="spread-plate" aria-label={`Calendar for ${item.name}`}>
        <div className="spread-photo">
          <img src={photo} alt={item.name} />
          <AssetCalendar month={month} today={today} events={events} known={known} onMonth={setMonth} onDay={(iso) => show("day", iso)} />
        </div>
        <div className="spread-caption">
          {next ? (
            <button
              type="button"
              className="spread-touch"
              onClick={() => {
                const iso = next.start < today ? today : next.start;
                setMonth(monthOf(iso));
                show("day", iso);
              }}
            >
              <em className="spread-line">{next.title}</em>
              <span className="spread-quiet">
                {next.start > today ? "Next" : next.start === next.end ? "Today" : "Now"}, {longDay(next.start)}{next.start === next.end ? "" : ` to ${longDay(next.end)}`}
              </span>
              {about ? <span className="spread-quiet spread-about">{about}</span> : null}
            </button>
          ) : (
            <p>
              <em>{known ? nextCare ? "No stays ahead" : "Nothing planned ahead" : mayRead && !bookingsLoad.failed && !careLoad.failed ? "Reading the calendar…" : "The calendar"}</em>
            </p>
          )}
          {live && prices.ready && !mayRead && !known ? (
            <button type="button" className="spread-text-button is-linked" onClick={() => setAsked(true)}>Show reservations and maintenance</button>
          ) : null}
          {bookingsLoad.failed || careLoad.failed ? (
            <FolioNotice
              fault={bookingsLoad.failed ? bookingsLoad.fault : careLoad.fault}
              message={bookingsLoad.failed ? bookingsLoad.message : careLoad.message}
              onRetry={() => {
                if (bookingsLoad.failed) bookingsLoad.retry();
                if (careLoad.failed) careLoad.retry();
              }}
            />
          ) : null}
          {lastCare || nextCare ? (
            <button type="button" className="spread-care spread-touch" onClick={() => show("care")}>
              <em className="spread-line">{lastCare?.title ?? nextCare.title}</em>
              {lastCare ? (
                <span className="spread-quiet">{lastCare.recorded ? "Last cared for " : ""}{doneText(lastCare, today)}</span>
              ) : null}
              {nextCare ? (
                <span className="spread-quiet">
                  {lastCare ? `Next, ${nextCare.title}, ${dueText(nextCare, today)}` : `Next upkeep, ${dueText(nextCare, today)}`}
                </span>
              ) : null}
            </button>
          ) : serviceLoad.failed ? (
            <p className="spread-care spread-quiet">{serviceLoad.message}</p>
          ) : careLoad.data && aheadLoad.data && (!mayReadServices || serviceLoad.data) ? (
            <p className="spread-care spread-quiet">No upkeep on record yet</p>
          ) : null}
        </div>
        {shown ? (
          <section
            ref={cardBox}
            className="spread-card"
            role="dialog"
            aria-labelledby="spread-card-title"
            onKeyDown={(event) => { if (event.key === "Escape" && cardBox.current?.contains(event.target as Node)) close(); }}
          >
            <div className="spread-card-head">
              <h3 id="spread-card-title" ref={cardTitle} tabIndex={-1}>{shown.title}</h3>
              <button type="button" className="spread-icon" aria-label="Close" onClick={close}>
                <svg aria-hidden="true" width="15" height="15" viewBox="0 0 15 15"><path d="M1 1l13 13M14 1L1 14" /></svg>
              </button>
            </div>
            {shown.note ? <p className="spread-card-note">{shown.note}</p> : null}
            {shown.rows?.length ? <CardRows rows={shown.rows} /> : null}
            {shown.body}
          </section>
        ) : null}
      </section>

      {reserving != null ? (
        <BookAssetDialog
          assets={[{ id: item.id, officeId: item.officeId, name: item.name, tags: item.tags, kind: item.kind }]}
          officeId={item.officeId}
          initialAssetId={item.id}
          initialDay={reserving}
          canConfirm={canManage}
          onClose={() => setReserving(null)}
          onSaved={() => {
            setReserving(null);
            // A calendar kept from earlier in the visit is read again, so the new reservation shows.
            setAsked(true);
            aheadLoad.retry();
          }}
        />
      ) : null}
    </article>
  );
}

function CardRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="spread-facts">
      {rows.map(([label, value], index) => (
        <div key={`${label}-${index}`}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
