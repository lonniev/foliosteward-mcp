import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { MembersPanel } from "../components/MembersPanel.tsx";
import { listPeople, savePerson, setPersonTeam, type LivePerson } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { useLens } from "../lens.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";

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

export default function People() {
  const { scope, offices, officeRole } = useOffice();
  const { lens } = useLens();
  const { session } = useAppShell();
  const [params, setParams] = useSearchParams();
  const team = params.get("team") ?? "";
  const [draft, setDraft] = useState<typeof EMPTY | null>(null);
  const [note, setNote] = useState("");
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

  useEffect(() => {
    setNote("");
  }, [scope, team]);

  const visible = useMemo(() => rows, [rows]);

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

  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader
        title="People"
        action={manage ? (
          <button type="button" className="chip chip-accent" onClick={() => setDraft({ ...EMPTY, officeId })}>
            Add
          </button>
        ) : null}
      />

      <div className="nav-row" role="group" aria-label="Team">
        {TEAMS.map((item) => (
          <button
            key={item.id || "all"}
            type="button"
            className={team === item.id ? "chip chip-on" : "chip"}
            onClick={() => setParams(item.id ? { team: item.id } : {})}
          >
            {item.label}
          </button>
        ))}
      </div>

      {draft ? (
        <section className="card form-card" aria-label={draft.id ? "Edit person" : "Add person"}>
          <div className="form-grid">
            <label>
              Name
              <input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label>
              Role
              <input className="field" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })} />
            </label>
            <label>
              Category
              <select className="field" value={draft.category || "vendor"} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                {CATEGORIES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
            <label>
              npub
              <input className="field mono" value={draft.npub} onChange={(e) => setDraft({ ...draft, npub: e.target.value })} />
            </label>
            <label>
              Email
              <input className="field" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
            </label>
            <label>
              Phone
              <input className="field" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            </label>
            <label className="form-span">
              Notes
              <textarea className="field" rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </label>
          </div>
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

      {note ? <p className="muted" role="status">{note}</p> : null}

      {folio.failed ? (
        <>
          <FolioNotice fault={folio.fault} message={folio.message} onRetry={folio.retry} />
          <FolioGhost lens={lens} kind="people" />
        </>
      ) : visible.length === 0 && folio.data ? (
        <EmptyState
          scene="falconer"
          title={team ? `No ${group.toLowerCase()} on this folio yet.` : "No people on this folio yet."}
          action={manage ? { label: "Add a person", onClick: () => setDraft({ ...EMPTY, officeId }) } : undefined}
        />
      ) : (
        <div className="stack">
          {visible.map((person) => (
            <article key={person.id} className="advisor" style={{ padding: "0.65rem 0.8rem" }}>
              <div className="meta-row">
                <strong>{person.name || person.npub}</strong>
                <OfficeBadge officeId={person.office_id} />
                {manage ? (
                  <button
                    type="button"
                    className="chip"
                    onClick={() =>
                      setDraft({
                        id: person.rolodex_id || "",
                        officeId: person.office_id,
                        name: person.name,
                        role: person.role,
                        npub: person.npub,
                        email: person.email,
                        phone: person.phone,
                        notes: person.notes,
                        category: person.category || "vendor",
                      })
                    }
                  >
                    Edit
                  </button>
                ) : null}
              </div>
              <div className="muted">{[person.role, person.category].filter(Boolean).join(" · ")}</div>
              {person.email ? <div className="muted">{person.email}</div> : null}
              {person.phone ? <div className="muted">{person.phone}</div> : null}
              {person.npub ? <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>{person.npub}</div> : <div className="muted">No sign-in</div>}
              {person.rolodex_id || person.id ? (
                <AttachmentsPanel
                  officeId={person.office_id}
                  subjectRef={folioRecordRef(person.office_id, person.rolodex_id ? "person" : "staff", person.rolodex_id || person.staff_id || person.id)}
                  kind={person.category === "vendor" ? "vendor" : "person"}
                  name={person.name || "Person"}
                  canWrite={manage}
                />
              ) : null}
              <div className="nav-row" style={{ marginTop: "0.35rem" }}>
                {TEAMS.filter((item) => item.id).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={person.teams.includes(item.id) ? "chip chip-on" : "chip"}
                    disabled={!manage}
                    onClick={() => void toggleTeam(person, item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {team === "family" ? <MembersPanel /> : null}
    </div>
  );
}
