import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { MembersPanel } from "../components/MembersPanel.tsx";
import { folioRecordRef, listPeople, savePerson, setPersonTeam, type LivePerson } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { FolioModal } from "../components/FolioModal.tsx";
import { useLens } from "../lens.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { CardActions } from "../components/CardActions.tsx";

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
};

const PAGE_SIZE = 20;

type PersonDraft = typeof EMPTY;

function personLabel(person: LivePerson): string {
  return person.name || person.npub || "Person";
}

function personMonogram(person: LivePerson): string {
  const source = (person.name || person.role || person.category || "").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (!parts.length) return "·";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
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
    </div>
  );
}

function draftFromPerson(person: LivePerson): PersonDraft {
  return {
    id: person.rolodex_id || "",
    officeId: person.office_id,
    name: person.name,
    role: person.role,
    npub: person.npub,
    email: person.email,
    phone: person.phone,
    notes: person.notes,
    category: person.category || "vendor",
  };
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
  const folio = useFolioLoad(
    session.signedIn,
    `${scope}:${team}`,
    () => listPeople(scope === "all" ? "all" : scope, team),
    "People could not be loaded.",
  );
  const rows = folio.data?.rows ?? [];
  const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const manage = officeId ? canManageMembers(officeRole(officeId)) : false;
  const group = TEAMS.find((item) => item.id === team)?.label ?? "All";
  const principal = lens === "principal";

  useEffect(() => {
    setNote("");
    setOffset(0);
    setSelectedId(null);
  }, [scope, team, lens]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle || principal) return rows;
    return rows.filter((person) =>
      [person.name, person.role, person.category, person.email, person.phone, person.npub, person.notes, ...person.teams]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [rows, query, principal]);

  const pageRows = principal ? visible : visible.slice(offset, offset + PAGE_SIZE);
  const selected = rows.find((person) => person.id === selectedId) ?? null;
  const pageStart = visible.length === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + PAGE_SIZE, visible.length);

  async function save() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return;
    const fields = [
      draft.email.trim() ? { key: "email", value: draft.email.trim() } : null,
      draft.phone.trim() ? { key: "phone", value: draft.phone.trim() } : null,
    ].filter((field): field is { key: string; value: string } => field != null);
    try {
      const saved = await savePerson({
        office_id: draft.officeId || officeId,
        name,
        role: draft.role.trim(),
        contact_npub: draft.npub.trim(),
        notes: draft.notes.trim(),
        category: draft.category || "vendor",
        custom_fields: JSON.stringify(fields),
        entry_id: draft.id.startsWith("rol-") || draft.id.startsWith("r-") ? draft.id : "",
      });
      if (team && draft.npub.trim()) {
        await setPersonTeam(draft.officeId || officeId, draft.npub.trim(), team, true);
      }
      void saved;
      setDraft(null);
      folio.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The person could not be saved.");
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

  function openAdd() {
    setDraft({ ...EMPTY, officeId });
  }

  function setTeam(next: string) {
    const nextParams = new URLSearchParams(params);
    if (next) nextParams.set("team", next);
    else nextParams.delete("team");
    setParams(nextParams);
  }

  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader
        title="People"
        action={manage ? (
          <button type="button" className="chip chip-accent" onClick={openAdd}>
            Add
          </button>
        ) : null}
      />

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

      {draft && principal ? (
        <section className="card form-card" aria-label={draft.id ? "Edit person" : "Add person"}>
          <PersonForm draft={draft} onChange={setDraft} />
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="chip" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      {draft && !principal ? (
        <FolioModal title={draft.id ? "Edit person" : "Add person"} onClose={() => setDraft(null)}>
          <PersonForm draft={draft} onChange={setDraft} />
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="chip" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </FolioModal>
      ) : null}

      {note ? <p className="muted" role="status">{note}</p> : null}

      {folio.failed ? (
        <>
          <FolioNotice fault={folio.fault} message={folio.message} onRetry={folio.retry} />
          <FolioGhost lens={lens} kind="people" />
        </>
      ) : visible.length === 0 && folio.data ? (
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
        <>
          <section className="people-gallery" aria-label="People gallery">
            {pageRows.map((person) => (
              <button
                key={person.id}
                type="button"
                className="trophy-card people-card"
                onClick={() => setSelectedId(person.id)}
                aria-pressed={selectedId === person.id}
                aria-label={personLabel(person)}
              >
                <div className="people-monogram-frame" aria-hidden="true">
                  <span className="people-monogram">{personMonogram(person)}</span>
                </div>
                <div className="trophy-body">
                  <div className="meta-row">
                    <div className="kicker">{person.role || categoryLabel(person.category) || "Person"}</div>
                    <OfficeBadge officeId={person.office_id} />
                  </div>
                  <div className="trophy-name">{personLabel(person)}</div>
                  <div className="muted">{[person.role, person.category].filter(Boolean).join(" · ")}</div>
                  <dl className="trophy-stats">
                    <div>
                      <dt>Team</dt>
                      <dd>{person.teams.length ? person.teams.join(", ") : "—"}</dd>
                    </div>
                    <div>
                      <dt>Category</dt>
                      <dd>{categoryLabel(person.category) || "—"}</dd>
                    </div>
                    <div>
                      <dt>Sign-in</dt>
                      <dd>
                        <span className="badge badge-ok">{person.npub ? "Keyed" : "None"}</span>
                      </dd>
                    </div>
                  </dl>
                </div>
              </button>
            ))}
          </section>
          {selected ? (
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
                    <button type="button" className="chip" onClick={() => setDraft(draftFromPerson(selected))}>
                      Edit
                    </button>
                  ) : null}
                  <button type="button" className="chip" onClick={() => setSelectedId(null)}>
                    Close
                  </button>
                </CardActions>
              </div>
              <div className="muted">{[selected.role, selected.category].filter(Boolean).join(" · ")}</div>
              {selected.email ? <div className="muted">{selected.email}</div> : null}
              {selected.phone ? <div className="muted">{selected.phone}</div> : null}
              {selected.notes ? <p className="muted">{selected.notes}</p> : null}
              {selected.npub ? (
                <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>{selected.npub}</div>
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
                    onClick={() => void toggleTeam(selected, item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <section className="stack" aria-label="People directory">
          <div className="nav-row wrap-row">
            <input
              className="field"
              style={{ maxWidth: "16rem" }}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
              }}
              placeholder="Search"
              aria-label="Search people"
            />
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {crossOffice ? <th>Office</th> : null}
                  <th>Name</th>
                  <th>Role</th>
                  <th>Category</th>
                  <th>Team</th>
                  <th>Contact</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((person) => (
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
                        <button type="button" className="chip" onClick={() => setSelectedId(person.id)}>
                          View
                        </button>
                        {manage ? (
                          <button type="button" className="chip" onClick={() => setDraft(draftFromPerson(person))}>
                            Edit
                          </button>
                        ) : null}
                      </CardActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="meta-row">
            <span className="muted num">{pageStart}–{pageEnd} of {visible.length}</span>
            <CardActions>
              <button type="button" className="chip" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                Prev
              </button>
              <button type="button" className="chip" disabled={offset + PAGE_SIZE >= visible.length} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Next
              </button>
            </CardActions>
          </div>
          {selected ? (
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
                    <button type="button" className="chip" onClick={() => setDraft(draftFromPerson(selected))}>
                      Edit
                    </button>
                  ) : null}
                  <button type="button" className="chip" onClick={() => setSelectedId(null)}>
                    Close
                  </button>
                </CardActions>
              </div>
              <div className="muted">{[selected.role, selected.category].filter(Boolean).join(" · ")}</div>
              {selected.email ? <div className="muted">{selected.email}</div> : null}
              {selected.phone ? <div className="muted">{selected.phone}</div> : null}
              {selected.notes ? <p className="muted">{selected.notes}</p> : null}
              {selected.npub ? (
                <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>{selected.npub}</div>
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
                    onClick={() => void toggleTeam(selected, item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </section>
      )}

      {team === "family" ? <MembersPanel /> : null}
    </div>
  );
}
