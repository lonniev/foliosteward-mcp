import { useState } from "react";
import { X } from "lucide-react";
import { ActionButton } from "./ActionButton.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { RecordPicker } from "./RecordPicker.tsx";
import { deleteCommission, folioFailureMessage, saveCommission, type CommissionPerson, type CommissionRow } from "../lib/mcp.ts";

const refs = (people: CommissionPerson[]) => people.map((person) => person.ref).join(",");

/** Relates a CommissionMarket commission to the folio by its link, or changes what a tracked one is for. */
export function RelateCommission({ officeId, row, subject, marketUnread = false, onSaved, onClose }: {
  officeId: string;
  /** The commission already listed. Left out, this asks for a link. */
  row?: CommissionRow;
  /** What a new one starts out being for. */
  subject?: { ref: string; name: string };
  /** CommissionMarket cannot be read, so its title and dates are asked for here. */
  marketUnread?: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [link, setLink] = useState("");
  const [about, setAbout] = useState(row ? { ref: row.subject_ref ?? "", name: row.subject ?? "" } : subject ?? { ref: "", name: "" });
  // Whoever claimed it comes from CommissionMarket and is not ours to change.
  const claimed = (row?.people ?? []).filter((person) => person.npub);
  const named = (row?.people ?? []).filter((person) => !person.npub);
  const [people, setPeople] = useState(named);
  const [facts, setFacts] = useState({ title: row?.title ?? "", created_on: row?.created_on ?? "", due: row?.due ?? "" });
  const [askFacts, setAskFacts] = useState(marketUnread);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [fault, setFault] = useState("");

  async function save() {
    setFault("");
    setSaving(true);
    try {
      await saveCommission({
        office_id: officeId,
        ...(row?.id ? { commission_id: row.id } : { market_url: row?.href ?? link.trim() }),
        ...(about.ref !== (row?.subject_ref ?? "") ? { subject_ref: about.ref } : {}),
        ...(refs(people) !== refs(named) ? { people: refs(people) } : {}),
        ...(askFacts ? facts : {}),
      });
      onSaved();
      onClose();
    } catch (err) {
      setFault(folioFailureMessage(err, "The commission could not be saved."));
      if (/title/.test((err as Error).message)) setAskFacts(true);
      setSaving(false);
    }
  }

  return (
    <FolioDialog
      title={row ? row.title || "Commission" : "Relate a commission"}
      storageKey="foliosteward:dialog-rect:commission"
      height={400}
      onClose={onClose}
    >
      <div className="form-grid">
        {row ? null : (
          <label className="form-span">
            CommissionMarket link
            <input
              className="field"
              type="url"
              inputMode="url"
              value={link}
              placeholder="Paste the commission’s page address"
              onChange={(event) => setLink(event.target.value)}
            />
          </label>
        )}
        {askFacts ? (
          <>
            <label className="form-span">
              Title
              <input className="field" value={facts.title} onChange={(event) => setFacts({ ...facts, title: event.target.value })} />
            </label>
            <label>
              Created
              <input className="field" type="date" value={facts.created_on} onChange={(event) => setFacts({ ...facts, created_on: event.target.value })} />
            </label>
            <label>
              Due
              <input className="field" type="date" value={facts.due} onChange={(event) => setFacts({ ...facts, due: event.target.value })} />
            </label>
          </>
        ) : null}
        <div className="form-field">
          <span>For</span>
          <RecordPicker
            officeId={officeId}
            kinds={["place", "asset"]}
            label="For"
            placeholder="An asset or a place"
            held={about.name}
            onPick={(option) => setAbout({ ref: option?.ref ?? "", name: option?.label ?? "" })}
          />
        </div>
        <div className="form-field">
          <span>People</span>
          <RecordPicker
            officeId={officeId}
            kinds={["assignee"]}
            label="People"
            placeholder="Add a person or a vendor"
            onPick={(option) => {
              if (option && !people.some((person) => person.ref === option.ref)) setPeople([...people, { ref: option.ref, name: option.label }]);
            }}
          />
          {claimed.length || people.length ? (
            <div className="nav-row wrap-row">
              {claimed.map((person) => <span key={person.npub} className="tag-chip">{person.name}</span>)}
              {people.map((person) => (
                <button
                  key={person.ref}
                  type="button"
                  className="tag-chip tag-picker-held"
                  aria-label={`Remove ${person.name}`}
                  onClick={() => setPeople(people.filter((held) => held !== person))}
                >
                  {person.name}
                  <X size={12} aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      {fault ? <p role="alert" className="muted">{fault}</p> : null}
      <div className="card-actions" style={{ marginTop: "0.7rem" }}>
        {row?.id && !row.named_here ? (
          <ActionButton action="delete" label="Stop tracking" disabled={saving} onClick={() => setRemoving(true)} />
        ) : null}
        <ActionButton action="close" onClick={onClose}>Cancel</ActionButton>
        <ActionButton action="save" accent disabled={saving || !(row || link.trim())} onClick={() => void save()}>
          {saving ? "Saving…" : "Save"}
        </ActionButton>
      </div>
      {removing && row?.id ? (
        <ConfirmDialog
          title="Stop tracking this commission?"
          confirmLabel="Stop tracking"
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await deleteCommission(row.id!).catch((err) => {
              throw new Error(folioFailureMessage(err, "The commission could not be removed."));
            });
            onSaved();
            onClose();
          }}
        >
          <p>“{row.title}” leaves this list. It stays on CommissionMarket.</p>
        </ConfirmDialog>
      ) : null}
    </FolioDialog>
  );
}
