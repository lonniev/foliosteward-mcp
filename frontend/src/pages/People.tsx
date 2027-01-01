import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { shortNpub, clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import {
  PageControls,
  SortHeader,
  TableFilter,
  TableShell,
  useAppShell,
  type GalleryItem,
} from "@tollbooth-dpyc/web/react";
import { ConnectedServices } from "../components/ConnectedServices.tsx";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { LoadingQuotes } from "../components/LoadingQuotes.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { MembersPanel } from "../components/MembersPanel.tsx";
import {
  folioFailureMessage, folioRecordRef, listPeople, saveDocument, savePerson, setPersonTeam, type LivePerson,
} from "../lib/mcp.ts";
import { forgetFolioSessions } from "../lib/folioSession.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { OfficeBadge, canManageMembers, roleLabel, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { FolioModal } from "../components/FolioModal.tsx";
import { useLens } from "../lens.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { FacePlaceholder } from "../components/PersonFace.tsx";
import { PersonKeys } from "../components/PersonKeys.tsx";
import { PagedCarousel } from "../components/PagedCarousel.tsx";
import { PersonSpotlight } from "../components/PersonSpread.tsx";
import { SpreadPager } from "../components/SpreadPager.tsx";
import { imageMime, isImageFile } from "../lib/imageFile.ts";
import { usePersonPictures } from "../lib/personFaces.ts";
import { everyPerson, getPersonRecord } from "../lib/personRecord.ts";
import { forgetDisplayPhoto } from "../lib/propertyPhoto.ts";
import { uploadVaultFile } from "../lib/vault.ts";
import { PAGE_CONTROLS, PORTRAIT_RATIO, SORT_HEADER, TABLE_FILTER, TABLE_SHELL, pageFromOffset, sortRows } from "../lib/tableUi.ts";
import { ActionButton } from "../components/ActionButton.tsx";

const TEAMS = [
  { id: "", label: "All" },
  { id: "crew", label: "Crew" },
  { id: "family", label: "Family" },
  { id: "advisors", label: "Advisors" },
  { id: "craftsmen", label: "Craftsmen" },
] as const;

const CATEGORIES = [
  { id: "owner", label: "Owner" },
  { id: "family", label: "Family" },
  { id: "family_poa", label: "Family POA" },
  { id: "decision_maker", label: "Decision maker" },
  { id: "accountant", label: "Accountant" },
  { id: "lawyer", label: "Lawyer" },
  { id: "bank", label: "Bank" },
  { id: "clergy", label: "Clergy" },
  { id: "vendor", label: "Vendor" },
] as const;

const EMPTY = {
  id: "",
  officeId: "",
  name: "",
  role: "",
  npub: "",
  email: "",
  phone: "",
  notes: "",
  category: "vendor",
  nip05: "",
  /** Fields this form does not show, kept as they are. */
  otherFields: [] as { key: string; value: string }[],
  /** Seats already held, so saving from a team's tab asks for no second one. */
  teams: [] as string[],
  photoId: "",
  photo: null as File | null,
};

const PAGE_SIZE = 20;

const NOBODY: LivePerson[] = [];

type PersonDraft = typeof EMPTY;

function personLabel(person: LivePerson): string {
  return person.name || shortNpub(person.npub) || "Person";
}

function categoryLabel(category: string): string {
  return CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

function PersonForm({
  draft,
  onChange,
}: {
  draft: PersonDraft;
  onChange: (next: PersonDraft) => void;
}) {
  return (
    <div className="form-grid">
      <label>
        Name
        <input className="field" value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      </label>
      <label>
        Role
        <input className="field" value={draft.role} onChange={(e) => onChange({ ...draft, role: e.target.value })} />
      </label>
      <label>
        Category
        <select className="field" value={draft.category || "vendor"} onChange={(e) => onChange({ ...draft, category: e.target.value })}>
          {CATEGORIES.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </label>
      <label>
        npub
        <input className="field mono" value={draft.npub} onChange={(e) => onChange({ ...draft, npub: e.target.value })} />
      </label>
      <label>
        NIP-05
        <input className="field" value={draft.nip05} placeholder="name@domain" onChange={(e) => onChange({ ...draft, nip05: e.target.value })} />
      </label>
      <label>
        Email
        <input className="field" value={draft.email} onChange={(e) => onChange({ ...draft, email: e.target.value })} />
      </label>
      <label>
        Phone
        <input className="field" value={draft.phone} onChange={(e) => onChange({ ...draft, phone: e.target.value })} />
      </label>
      <label className="form-span">
        Notes
        <textarea className="field" rows={2} value={draft.notes} onChange={(e) => onChange({ ...draft, notes: e.target.value })} />
      </label>
      <label>
        Photo
        <input
          className="field"
          type="file"
          accept="image/*"
          onChange={(e) => onChange({ ...draft, photo: e.target.files?.[0] ?? null })}
        />
      </label>
      {draft.photoId ? (
        <CardActions>
          <ActionButton action="delete" onClick={() => onChange({ ...draft, photoId: "", photo: null })}>Remove photo</ActionButton>
        </CardActions>
      ) : null}
    </div>
  );
}

/** The form, filled from the person's own record, since a save replaces every field. */
async function draftFromPerson(person: LivePerson): Promise<PersonDraft> {
  const record = await getPersonRecord(person);
  return {
    nip05: record.nip05,
    otherFields: record.custom_fields.filter((field) => !/^(e-?mail|phone|tel|telephone|mobile|cell)$/i.test(field.key.trim())),
    teams: person.teams,
    photoId: person.display_photo_document_id || "",
    photo: null,
    id: person.rolodex_id || "",
    officeId: person.office_id,
    name: person.name,
    role: person.role,
    npub: person.npub,
    email: person.email,
    phone: person.phone,
    notes: record.notes,
    category: person.category || (person.teams.includes("family") ? "family" : "vendor"),
  };
}

function PersonDetails({
  selected,
  manage,
  onEdit,
  onClose,
  onToggleTeam,
}: {
  selected: LivePerson;
  manage: boolean;
  onEdit: () => void;
  onClose: () => void;
  onToggleTeam: (person: LivePerson, label: string) => void;
}) {
  const record = useFolioLoad(Boolean(selected.rolodex_id), `person-record:${selected.office_id}:${selected.rolodex_id}`, () => getPersonRecord(selected));
  const notes = record.data?.notes ?? selected.notes;
  return (
    <section className="card people-spotlight" aria-label="Person details">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        <div>
          <div className="kicker">{selected.role || categoryLabel(selected.category) || "Person"}</div>
          <h2 className="display" style={{ fontSize: "1.35rem", margin: 0 }}>
            {personLabel(selected)}
          </h2>
        </div>
        <CardActions>
          {manage ? (
            <ActionButton action="edit" label="Edit" onClick={onEdit} />
          ) : null}
          <ActionButton action="close" label="Close" onClick={onClose} />
        </CardActions>
      </div>
      <div className="muted">{[selected.role, selected.category].filter(Boolean).join(" · ")}</div>
      {selected.email ? <div className="muted">{selected.email}</div> : null}
      {selected.phone ? <div className="muted">{selected.phone}</div> : null}
      {notes ? <p className="muted">{notes}</p> : null}
      {selected.npub ? (
        <PersonKeys nip05={selected.nip05} npub={selected.npub} />
      ) : (
        <div className="muted">No sign-in</div>
      )}
      {selected.rolodex_id || selected.id ? (
        <AttachmentsPanel
          officeId={selected.office_id}
          subjectRef={folioRecordRef(selected.office_id, selected.rolodex_id ? "person" : "staff", selected.rolodex_id || selected.staff_id || selected.id)}
          kind={selected.category === "vendor" ? "vendor" : "person"}
          name={selected.name || "Person"}
          canWrite={manage}
        />
      ) : null}
      <div className="nav-row" style={{ marginTop: "0.35rem" }}>
        {TEAMS.filter((item) => item.id).map((item) => (
          <button
            key={item.id}
            type="button"
            className={selected.teams.includes(item.id) ? "chip chip-on" : "chip"}
            disabled={!manage}
            onClick={() => onToggleTeam(selected, item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function People() {
  const { scope, offices, officeRole, crossOffice } = useOffice();
  const { lens } = useLens();
  const { session } = useAppShell();
  const [params, setParams] = useSearchParams();
  const team = params.get("team") ?? "";
  const [draft, setDraft] = useState<PersonDraft | null>(null);
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [lastOpen, setLastOpen] = useState("");
  const [saving, setSaving] = useState(false);
  const principal = lens === "principal";
  const prices = usePriceSignals();
  const folio = useFolioLoad(
    session.signedIn && prices.ready,
    principal ? `people:${scope}:${team}:every` : `people:${scope}:${team}:${offset}`,
    async () => {
      const office = scope === "all" ? "all" : scope;
      if (!principal) return listPeople(office, team, { limit: PAGE_SIZE, offset });
      // The pages turn through everyone, so this lens reads them all.
      return everyPerson(office, team);
    },
    "People could not be loaded.",
  );
  const rows = folio.data?.rows ?? NOBODY;
  const total = folio.data?.total ?? 0;
  const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const manage = officeId ? canManageMembers(officeRole(officeId)) : false;
  const group = TEAMS.find((item) => item.id === team)?.label ?? "All";

  useEffect(() => {
    setNote("");
    setOffset(0);
    setSelectedId(null);
    setLastOpen("");
  }, [scope, team, lens]);

  const visible = useMemo(() => {
    const filtered = principal
      ? rows
      : filterRows(rows, { search: query }, {
          text: (person) =>
            [person.name, person.role, person.category, person.email, person.phone, person.npub, person.notes, ...person.teams].join(" "),
        });
    return sortRows(filtered, sortCol, sortDir, (person, col) => {
      if (col === "name") return personLabel(person);
      if (col === "role") return person.role;
      if (col === "category") return categoryLabel(person.category);
      if (col === "team") return person.teams.join(", ");
      if (col === "contact") return person.email || person.phone || (person.npub ? "Keyed" : "No sign-in");
      return "";
    });
  }, [rows, query, principal, sortCol, sortDir]);

  const selected = rows.find((person) => person.id === selectedId) ?? null;
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);

  // The open person's place in the row.
  const at = principal && selected ? visible.indexOf(selected) : -1;
  const pictures = usePersonPictures(principal ? rows : NOBODY);
  const cards: GalleryItem[] = visible.map((person) => ({
    id: person.id,
    src: pictures[person.id] || undefined,
    alt: personLabel(person),
    badge: (
      <div className="meta-row">
        <div className="kicker">{roleLabel(person.role) || categoryLabel(person.category) || "Person"}</div>
        <OfficeBadge officeId={person.office_id} />
      </div>
    ),
    caption: personLabel(person),
    meta: (
      <>
        <div className="muted">{person.teams.map((label) => TEAMS.find((item) => item.id === label)?.label ?? label).join(", ")}</div>
        <PersonKeys nip05={person.nip05} npub={person.npub} short />
      </>
    ),
  }));

  async function save() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return;
    const office = draft.officeId || officeId;
    const fields = [
      ...draft.otherFields,
      draft.email.trim() ? { key: "email", value: draft.email.trim() } : null,
      draft.phone.trim() ? { key: "phone", value: draft.phone.trim() } : null,
    ].filter((field): field is { key: string; value: string } => field != null);
    if (draft.photo && !isImageFile(draft.photo)) {
      setNote("Choose an image for the photo.");
      return;
    }
    setSaving(true);
    setNote("");
    try {
      const entry = {
        office_id: office,
        name,
        role: draft.role.trim(),
        contact_npub: draft.npub.trim(),
        notes: draft.notes.trim(),
        category: draft.category || "vendor",
        custom_fields: JSON.stringify(fields),
        nip05: draft.nip05.trim(),
      };
      let id = draft.id;
      if (draft.photo) {
        // The picture is filed on the person, so someone new is saved before it.
        if (!id) id = (await savePerson(entry)).entry?.id ?? "";
        setDraft({ ...draft, id });
        const filed = await saveDocument({
          office_id: office,
          subject_ref: folioRecordRef(office, "person", id),
          title: `${name} photo`,
          filename: draft.photo.name || "portrait.jpg",
          category: "photo",
          folder_path: `/People/${name.replaceAll("/", "-")}`,
          mime_type: imageMime(draft.photo),
        });
        const photo = await uploadVaultFile(filed.document, draft.photo);
        await savePerson({ ...entry, entry_id: id, display_photo_document_id: photo.id });
        if (draft.photoId) forgetDisplayPhoto(draft.photoId);
      } else {
        await savePerson({ ...entry, entry_id: id, ...(id ? { display_photo_document_id: draft.photoId } : {}) });
      }
      if (team && draft.npub.trim() && !draft.teams.includes(team)) {
        await setPersonTeam(office, draft.npub.trim(), team, true);
      }
      forgetFolioSessions("person-record:");
      setDraft(null);
      folio.retry();
    } catch (err) {
      setNote(folioFailureMessage(err, "The person could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  async function toggleTeam(person: LivePerson, label: string) {
    if (!person.npub) {
      setNote("A Nostr key (npub) is required before assigning a signed team seat.");
      return;
    }
    try {
      await setPersonTeam(person.office_id, person.npub, label, !person.teams.includes(label));
      folio.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The team seat could not be changed.");
    }
  }

  async function openEdit(person: LivePerson) {
    setNote("");
    try {
      setDraft(await draftFromPerson(person));
    } catch (err) {
      setNote(folioFailureMessage(err, "The record could not be opened to edit."));
    }
  }

  function openAdd() {
    setDraft({ ...EMPTY, officeId });
  }

  function setTeam(next: string) {
    const nextParams = new URLSearchParams(params);
    if (next) nextParams.set("team", next);
    else nextParams.delete("team");
    setParams(nextParams);
  }

  function onSort(col: string, dir: SortDir) {
    setSortCol(col);
    setSortDir(dir);
  }

  return (
    <div className="page people-page stack" data-lens={lens}>
      <PageHeader
        title="People"
        action={manage ? (
          <ActionButton action="add" accent onClick={openAdd}>
            Add
          </ActionButton>
        ) : null}
      />

      {at >= 0 ? null : (
        <div className="nav-row wrap-row" role="group" aria-label="Team">
          {TEAMS.map((item) => (
            <button
              key={item.id || "all"}
              type="button"
              className={team === item.id ? "chip chip-on" : "chip"}
              onClick={() => setTeam(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {draft ? (
        <FolioModal title={draft.id ? "Edit person" : "Add person"} onClose={() => setDraft(null)}>
          <PersonForm draft={draft} onChange={setDraft} />
          {note ? <p className="muted" role="alert">{note}</p> : null}
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <ActionButton action="save" accent onClick={() => void save()} disabled={saving}>
              Save
            </ActionButton>
            <ActionButton action="close" onClick={() => setDraft(null)}>
              Cancel
            </ActionButton>
          </div>
        </FolioModal>
      ) : null}

      {note && !draft ? <p className="muted" role="status">{note}</p> : null}

      {folio.failed ? (
        <FolioGhost lens={lens} kind="people" banner={<FolioNotice fault={folio.fault} message={folio.message} onRetry={folio.retry} />} />
      ) : session.signedIn && prices.ready && !folio.data && !folio.failed ? (
        <FolioGhost lens={lens} kind="people" />
      ) : (
        <>
          {!folio.data || folio.loading || folio.fetching ? <LoadingQuotes heading="Reading the people…" /> : null}
          {!folio.data ? null : visible.length === 0 ? (
        <EmptyState
          scene="falconer"
          title={
            query.trim() && !principal
              ? "No people match this search."
              : team
                ? `No ${group.toLowerCase()} on this folio yet.`
                : "No people on this folio yet."
          }
          action={manage ? { label: "Add a person", onClick: openAdd } : undefined}
        />
      ) : principal ? (
        at >= 0 && selected ? (
          <SpreadPager
            one="person"
            many="people"
            id={selected.id}
            name={personLabel(selected)}
            position={at + 1}
            total={visible.length}
            previous={visible[at - 1] && personLabel(visible[at - 1])}
            next={visible[at + 1] && personLabel(visible[at + 1])}
            onStep={(by) => setSelectedId(visible[at + by]?.id ?? null)}
            onClose={() => {
              setLastOpen(selected.id);
              setSelectedId(null);
            }}
          >
            <PersonSpotlight
              person={selected}
              name={personLabel(selected)}
              role={roleLabel(selected.role) || categoryLabel(selected.category) || "Person"}
              picture={pictures[selected.id] || ""}
              onLocation={folio.retry}
              record={(close) => (
                <PersonDetails
                  selected={selected}
                  manage={manage}
                  onEdit={() => void openEdit(selected)}
                  onClose={close}
                  onToggleTeam={(person, label) => void toggleTeam(person, label)}
                />
              )}
            />
          </SpreadPager>
        ) : (
          <div className="assets-board people-board">
            <PagedCarousel
              cards={cards}
              many="people"
              startAt={lastOpen}
              filter={`${scope}:${team}`}
              onOpen={setSelectedId}
              aspectRatio={PORTRAIT_RATIO}
              objectPosition="center top"
              renderPlaceholder={(card) => <FacePlaceholder npub={visible.find((person) => person.id === card.id)?.npub ?? ""} />}
            />
          </div>
        )
      ) : (
        <section className="stack" aria-label="People directory">
          <TableFilter
            search={{
              value: query,
              onSearch: (text) => {
                setQuery(text);
              },
              placeholder: "Search",
              label: "Search people",
            }}
            onClear={() => setQuery("")}
            classNames={TABLE_FILTER}
          />
          <TableShell classNames={TABLE_SHELL}>
            <thead>
              <tr>
                {crossOffice ? <th>Office</th> : null}
                <SortHeader label="Name" col="name" activeCol={sortCol} dir={sortDir} onSort={onSort} initialDir="asc" classNames={SORT_HEADER} />
                <SortHeader label="Role" col="role" activeCol={sortCol} dir={sortDir} onSort={onSort} initialDir="asc" classNames={SORT_HEADER} />
                <SortHeader label="Category" col="category" activeCol={sortCol} dir={sortDir} onSort={onSort} initialDir="asc" classNames={SORT_HEADER} />
                <SortHeader label="Team" col="team" activeCol={sortCol} dir={sortDir} onSort={onSort} initialDir="asc" classNames={SORT_HEADER} />
                <SortHeader label="Contact" col="contact" activeCol={sortCol} dir={sortDir} onSort={onSort} initialDir="asc" classNames={SORT_HEADER} />
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((person) => (
                <tr key={person.id}>
                  {crossOffice ? (
                    <td>
                      <OfficeBadge officeId={person.office_id} />
                    </td>
                  ) : null}
                  <td>{personLabel(person)}</td>
                  <td>{person.role || "—"}</td>
                  <td>{categoryLabel(person.category) || "—"}</td>
                  <td>{person.teams.length ? person.teams.join(", ") : "—"}</td>
                  <td>{person.email || person.phone || (person.npub ? "Keyed" : "No sign-in")}</td>
                  <td>
                    <CardActions>
                      <ActionButton action="view" label="View" onClick={() => setSelectedId(person.id)} />
                      {manage ? (
                        <ActionButton action="edit" label="Edit" onClick={() => void openEdit(person)} />
                      ) : null}
                    </CardActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <PageControls
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPage={(next) => setOffset(next * PAGE_SIZE)}
            classNames={PAGE_CONTROLS}
          />
          {selected ? (
            <PersonDetails
              selected={selected}
              manage={manage}
              onEdit={() => void openEdit(selected)}
              onClose={() => setSelectedId(null)}
              onToggleTeam={(person, label) => void toggleTeam(person, label)}
            />
          ) : null}
        </section>
          )}
        </>
      )}

      {team === "family" ? <MembersPanel /> : null}
      {at >= 0 ? null : <ConnectedServices />}
    </div>
  );
}
