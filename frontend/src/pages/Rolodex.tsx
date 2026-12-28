import { useEffect, useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { loadRolodex, newId, saveRolodex } from "../data/store.ts";
import { FAMILY, type CustomField, type OfficeId, type RolodexCategory, type RolodexEntry } from "../data/sample.ts";
import { humanError, listRolodex as listLiveRolodex } from "../lib/mcp.ts";
import { OfficeBadge, useOffice } from "../office.tsx";

const LIVE_CATEGORY: Record<string, RolodexCategory> = {
  accountant: "Accountants",
  lawyer: "Legal",
  bank: "Banks",
  clergy: "Clergy",
  family_poa: "Family",
  decision_maker: "Family",
  vendor: "Family",
};

const CATS: Array<RolodexCategory | "All"> = ["All", "Accountants", "Legal", "Banks", "Clergy", "Family"];

const EMPTY: RolodexEntry = {
  id: "",
  officeId: "ashcombe",
  category: "Accountants",
  name: "",
  role: "",
  npub: "",
  nip05: "",
  notes: "",
  customFields: [],
};

function cloneEntry(entry: RolodexEntry): RolodexEntry {
  return { ...entry, customFields: entry.customFields.map((f) => ({ ...f })) };
}

export default function Rolodex() {
  const { matches, scope, crossOffice } = useOffice();
  const { session } = useAppShell();
  const [entries, setEntries] = useState<RolodexEntry[]>(() => loadRolodex());
  const [category, setCategory] = useState<(typeof CATS)[number]>("All");
  const [draft, setDraft] = useState<RolodexEntry | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!session.signedIn) {
      setEntries(loadRolodex());
      setLiveError(null);
      return;
    }
    let cancelled = false;
    listLiveRolodex(scope === "all" ? "all" : scope)
      .then((page) => {
        if (cancelled) return;
        setEntries(
          page.rows.map((row) => ({
            id: row.id,
            officeId: (row.office_id as OfficeId) || "ashcombe",
            category: LIVE_CATEGORY[row.category] ?? "Family",
            name: row.name,
            role: row.role || "",
            npub: row.npub,
            nip05: row.nip05,
            notes: row.notes,
            customFields: row.custom_fields ?? [],
          })),
        );
        setLiveError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLiveError(humanError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session.signedIn, scope]);

  const visible = useMemo(
    () => entries.filter((e) => matches(e.officeId) && (category === "All" || e.category === category)),
    [category, entries, matches],
  );
  const family = FAMILY.filter((m) => matches(m.officeId));

  function persist(next: RolodexEntry[]) {
    setEntries(next);
    saveRolodex(next);
  }

  function startAdd() {
    setDraft({ ...EMPTY, id: newId("r"), officeId: (scope === "all" ? "ashcombe" : scope) as OfficeId, customFields: [] });
  }

  function startEdit(entry: RolodexEntry) {
    setDraft(cloneEntry(entry));
  }

  function saveDraft() {
    if (!draft) return;
    const name = draft.name.trim();
    const npub = draft.npub.trim();
    if (!name || !npub) return;
    const cleaned: RolodexEntry = {
      ...draft,
      name,
      role: draft.role.trim(),
      npub,
      nip05: draft.nip05?.trim() || undefined,
      notes: draft.notes?.trim() || undefined,
      customFields: draft.customFields
        .map((f) => ({ key: f.key.trim(), value: f.value.trim() }))
        .filter((f) => f.key || f.value),
    };
    const exists = entries.some((e) => e.id === cleaned.id);
    persist(exists ? entries.map((e) => (e.id === cleaned.id ? cleaned : e)) : [...entries, cleaned]);
    setDraft(null);
  }

  function removeEntry(id: string) {
    persist(entries.filter((e) => e.id !== id));
    if (draft?.id === id) setDraft(null);
  }

  function setField(index: number, patch: Partial<CustomField>) {
    if (!draft) return;
    setDraft({
      ...draft,
      customFields: draft.customFields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  }

  return (
    <div className="page stack">
      <div className="meta-row">
        <div>
          <div className="kicker">Rolodex</div>
          <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
            {crossOffice ? "Cross-Families View" : "Family Governance"}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {session.signedIn ? "Live Nostr directory." : "Nostr directory. Sample data until you sign in."}
          </p>
          {liveError ? (
            <p className="muted" role="alert">
              {liveError}
            </p>
          ) : null}
        </div>
        <button type="button" className="chip chip-accent" onClick={startAdd}>
          Add
        </button>
      </div>

      {draft ? (
        <section className="card form-card" aria-label={entries.some((e) => e.id === draft.id) ? "Edit entry" : "Add entry"}>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
            {entries.some((e) => e.id === draft.id) ? "Edit" : "Add"}
          </h2>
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
              <select
                className="field"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value as RolodexCategory })}
              >
                {CATS.filter((c) => c !== "All").map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              npub
              <input className="field mono" value={draft.npub} onChange={(e) => setDraft({ ...draft, npub: e.target.value })} />
            </label>
            <label>
              NIP-05
              <input className="field" value={draft.nip05 ?? ""} onChange={(e) => setDraft({ ...draft, nip05: e.target.value })} />
            </label>
            <label className="form-span">
              Notes
              <textarea className="field" rows={2} value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </label>
          </div>
          <div className="kicker" style={{ marginTop: "0.75rem" }}>
            Fields
          </div>
          <div className="stack" style={{ marginTop: "0.4rem" }}>
            {draft.customFields.map((field, index) => (
              <div key={index} className="kv-row">
                <input
                  className="field"
                  placeholder="Key"
                  aria-label={`Field key ${index + 1}`}
                  value={field.key}
                  onChange={(e) => setField(index, { key: e.target.value })}
                />
                <input
                  className="field"
                  placeholder="Value"
                  aria-label={`Field value ${index + 1}`}
                  value={field.value}
                  onChange={(e) => setField(index, { value: e.target.value })}
                />
                <button
                  type="button"
                  className="chip"
                  onClick={() => setDraft({ ...draft, customFields: draft.customFields.filter((_, i) => i !== index) })}
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="chip"
              onClick={() => setDraft({ ...draft, customFields: [...draft.customFields, { key: "", value: "" }] })}
            >
              Add field
            </button>
          </div>
          <div className="nav-row" style={{ marginTop: "0.8rem" }}>
            <button type="button" className="chip chip-accent" onClick={saveDraft}>
              Save
            </button>
            <button type="button" className="chip" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Directory
        </h2>
        <div className="nav-row" style={{ marginBottom: "0.7rem" }} role="group" aria-label="Advisor category">
          {CATS.map((c) => (
            <button key={c} type="button" className={category === c ? "chip chip-on" : "chip"} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="two">
          {visible.map((entry) => (
            <article key={entry.id} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
              <div className="meta-row">
                <div className="kicker">{entry.category}</div>
                <OfficeBadge officeId={entry.officeId} />
                <div className="nav-row">
                  <button type="button" className="chip" onClick={() => startEdit(entry)}>
                    Edit
                  </button>
                  <button type="button" className="chip" onClick={() => removeEntry(entry.id)}>
                    Delete
                  </button>
                </div>
              </div>
              <strong>{entry.role}</strong>
              <div>{entry.name}</div>
              <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>
                {entry.npub}
              </div>
              {entry.nip05 ? <div className="muted">{entry.nip05}</div> : null}
              {entry.notes ? <div className="muted">{entry.notes}</div> : null}
              {entry.customFields.map((field) => (
                <div key={`${entry.id}-${field.key}`} className="muted">
                  {field.key}: {field.value}
                </div>
              ))}
            </article>
          ))}
        </div>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Family, POA & Authority
        </h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Member</th>
                <th>Seat</th>
                <th>POA</th>
                <th>Status</th>
                <th>Authority</th>
              </tr>
            </thead>
            <tbody>
              {family.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.seat}</td>
                  <td>{m.poa}</td>
                  <td>{m.poaStatus}</td>
                  <td style={{ whiteSpace: "normal" }}>{m.authority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
