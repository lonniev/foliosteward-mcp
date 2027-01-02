import { useEffect, useMemo, useState } from "react";
import { FolioDialog } from "./FolioDialog.tsx";
import {
  FolioError,
  folioFailureMessage,
  folioSubjectRef,
  everyPage,
  listPeople,
  listZones,
  requestBooking,
  type LiveAsset,
  type LiveBooking,
  type LivePerson,
} from "../lib/mcp.ts";
import { localTimeZone } from "../lib/schedule.ts";
import { tagsFromRecord } from "../lib/tags.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { FolioNotice } from "./FolioNotice.tsx";
import { ActionButton } from "./ActionButton.tsx";

export interface BookableAsset {
  id: string;
  officeId: string;
  name: string;
  tags: string[];
  kind: "property" | "asset";
}

export function bookableFromAsset(asset: LiveAsset): BookableAsset {
  return {
    id: asset.id,
    officeId: asset.office_id,
    name: asset.name,
    tags: tagsFromRecord(asset, "asset"),
    kind: "asset",
  };
}

export function BookAssetDialog({
  assets,
  people: peopleProp,
  officeId,
  initialAssetId = "",
  initialDay = "",
  canConfirm,
  onClose,
  onSaved,
}: {
  assets: BookableAsset[];
  people?: LivePerson[];
  officeId: string;
  initialAssetId?: string;
  initialDay?: string;
  canConfirm: boolean;
  onClose: () => void;
  onSaved: (booking: LiveBooking) => void;
}) {
  const [assetId, setAssetId] = useState(initialAssetId || assets[0]?.id || "");
  const [personKey, setPersonKey] = useState("");
  const [startsOn, setStartsOn] = useState(initialDay);
  const [endsOn, setEndsOn] = useState(initialDay);
  const [note, setNote] = useState("");
  const [people, setPeople] = useState<LivePerson[]>(peopleProp ?? []);
  const [roomIds, setRoomIds] = useState<string[]>([]);
  const [guests, setGuests] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [overrideReady, setOverrideReady] = useState(false);
  const zone = useMemo(() => localTimeZone(), []);

  useEffect(() => {
    if (peopleProp) {
      setPeople(peopleProp);
      return;
    }
    if (!officeId || officeId === "all") return;
    let cancelled = false;
    void listPeople(officeId, "", { limit: 100 })
      .then((page) => {
        if (!cancelled) setPeople(page.rows);
      })
      .catch(() => {
        if (!cancelled) setPeople([]);
      });
    return () => {
      cancelled = true;
    };
  }, [officeId, peopleProp]);

  const selected = assets.find((row) => row.id === assetId) ?? null;
  const selectedPerson = people.find((row) => row.id === personKey || row.npub === personKey) ?? null;

  const propertyId = selected?.kind === "property" ? selected.id : "";
  const rooms = useFolioLoad(Boolean(propertyId), `rooms:${propertyId}`, () =>
    everyPage((offset) => listZones(selected!.officeId, { property_id: propertyId, limit: 100, offset })));
  // The last property's rooms stay in hand while the next one's are read.
  const choices = (rooms.data ?? []).filter((row) => row.property_id === propertyId);

  async function save(override = false) {
    const next: string[] = [];
    if (!selected) next.push("Choose an asset.");
    if (!selectedPerson && !personKey.trim()) next.push("Choose a person.");
    if (!startsOn) next.push("Start is required.");
    if (!endsOn) next.push("End is required.");
    if (startsOn && endsOn && startsOn > endsOn) next.push("End must be on or after start.");
    if (next.length) {
      setErrors(next);
      return;
    }
    if (!selected) return;
    setBusy(true);
    setErrors([]);
    try {
      const saved = await requestBooking({
        office_id: selected.officeId,
        asset_id: selected.kind === "asset" ? selected.id : "",
        subject_ref: folioSubjectRef(selected.officeId, selected.kind, selected.id),
        starts_on: startsOn,
        ends_on: endsOn,
        holder_name: selectedPerson?.name || personKey.trim(),
        holder_person_id: selectedPerson?.id || "",
        booked_for_npub: selectedPerson?.npub || "",
        timezone: zone,
        purpose: note.trim(),
        notes: note.trim(),
        zone_ids: choices.filter((row) => roomIds.includes(row.id)).map((row) => row.id),
        guests: guests.split(",").map((name) => name.trim()).filter(Boolean),
        confirm: canConfirm,
        override,
      });
      setOverrideReady(false);
      onSaved(saved.booking);
    } catch (err) {
      const message =
        err instanceof FolioError && err.message
          ? err.message
          : folioFailureMessage(err, "Could not save this booking.");
      setErrors([message]);
      setOverrideReady(canConfirm && /maintenance/i.test(message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FolioDialog
      title="Book asset"
      onClose={onClose}
      storageKey="foliosteward:dialog-rect:book-asset"
      footer={
        <div className="folio-dialog-save">
          {errors.length ? (
            <div className="field-error save-error-summary" data-save-error role="alert">
              {errors.map((item) => (
                <p key={item}>{item}</p>
              ))}
            </div>
          ) : null}
          {overrideReady ? (
            <button type="button" className="chip" onClick={() => void save(true)} disabled={busy}>
              Override
            </button>
          ) : null}
          <ActionButton action="save" accent onClick={() => void save()} disabled={busy || (Boolean(propertyId) && rooms.fetching)}>
            Save
          </ActionButton>
        </div>
      }
    >
      <div className="form-grid">
        <label className="form-span">
          Asset
          <select className="field" aria-label="Asset" value={assetId} onChange={(event) => setAssetId(event.target.value)}>
            <option value="">Choose</option>
            {assets.map((row) => (
              <option key={`${row.kind}-${row.id}`} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-span">
          Person
          <select className="field" aria-label="Person" value={personKey} onChange={(event) => setPersonKey(event.target.value)}>
            <option value="">Choose</option>
            {people.map((row) => (
              <option key={row.id || row.npub || row.name} value={row.id || row.npub || row.name}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        {choices.length ? (
          <fieldset className="form-span book-rooms">
            <legend>Rooms</legend>
            {choices.map((row) => (
              <label key={row.id}>
                <input
                  type="checkbox"
                  checked={roomIds.includes(row.id)}
                  onChange={() => setRoomIds((held) => (held.includes(row.id) ? held.filter((id) => id !== row.id) : [...held, row.id]))}
                />
                {row.name}
              </label>
            ))}
            <span className="muted">Leave all clear to hold the whole property.</span>
          </fieldset>
        ) : null}
        {propertyId && rooms.failed ? <FolioNotice fault={rooms.fault} message="The rooms could not be read, so this holds the whole property." onRetry={rooms.retry} /> : null}
        <label className="form-span">
          Guests
          <input className="field" aria-label="Guests" placeholder="Names, with commas between" value={guests} onChange={(event) => setGuests(event.target.value)} />
        </label>
        <label>
          Start
          <input className="field" type="date" aria-label="Start" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
        </label>
        <label>
          End
          <input className="field" type="date" aria-label="End" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
        </label>
        <label className="form-span">
          Note
          <input className="field" aria-label="Note" value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>
    </FolioDialog>
  );
}
