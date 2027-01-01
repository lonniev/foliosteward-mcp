import { useEffect, useMemo, useState } from "react";
import { TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { formatStamp, newId, nowIso } from "../data/store.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { listDecisions as listLiveDecisions, listRolodex as listLiveRolodex } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import {
  type Decision,
  type DecisionStatus,
  type DeliveryPath,
  type OfficeId,
  type RolodexEntry,
} from "../data/folio.ts";
import { OfficeBadge, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { useLens } from "../lens.tsx";
import { ActionButton } from "../components/ActionButton.tsx";
import { DeleteDialog } from "../components/DeleteDialog.tsx";

const STATUSES: Array<DecisionStatus | "All"> = ["All", "Pending", "Approved", "Declined", "Deferred", "Withdrawn"];
const DELIVERIES: DeliveryPath[] = ["Secure Courier", "Pricing Studio Watch"];

function emptyDraft(rolodex: RolodexEntry[], officeId: OfficeId): Decision {
  return {
    id: newId("d"),
    officeId,
    title: "",
    matter: "",
    question: "",
    options: ["Approve", "Decline", "Defer"],
    deciderId: rolodex[0]?.id ?? "",
    requesterNpub: "",
    urgency: "Medium",
    due: "",
    delivery: "Secure Courier",
    status: "Pending",
    requestedAt: nowIso(),
  };
}

const LIVE_STATUS: Record<string, DecisionStatus> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  deferred: "Deferred",
  withdrawn: "Withdrawn",
};

export default function Decisions() {
  const { matches, scope, crossOffice, offices } = useOffice();
  const { lens } = useLens();
  const { session } = useAppShell();
  const [rolodex, setRolodex] = useState<RolodexEntry[]>([]);
  const [rows, setRows] = useState<Decision[]>([]);
  const prices = usePriceSignals();
  const folio = useFolioLoad(session.signedIn && prices.ready, `decisions:${scope}`, async () => {
    const page = await listLiveDecisions(scope === "all" ? "all" : scope);
    return page.rows.map((row) => ({
      id: row.id,
      officeId: row.office_id,
      title: row.title,
      matter: row.matter || "",
      question: row.question,
      options: row.options ?? ["Approve", "Decline", "Defer"],
      deciderId: row.decider_id || row.decider_npub,
      requesterNpub: row.requested_by,
      urgency: ((row.urgency || "medium").replace(/^./, (c) => c.toUpperCase()) as Decision["urgency"]),
      due: row.due || "",
      delivery: (row.delivery === "Pricing Studio Watch" ? "Pricing Studio Watch" : "Secure Courier") as Decision["delivery"],
      status: LIVE_STATUS[row.status] ?? "Pending",
      requestedAt: row.requested_at || "",
      respondedAt: row.responded_at,
      responseChoice: row.response_choice,
      responseNote: row.response_note,
      signedByNpub: row.decider_npub,
    }));
  });

  const rolodexLoad = useFolioLoad(session.signedIn && prices.ready, `rolodex:${scope}`, async () => {
    const page = await listLiveRolodex(scope === "all" ? "all" : scope);
    return page.rows.map((row) => ({
      id: row.id,
      officeId: row.office_id,
      category: "Family" as const,
      name: row.name,
      role: row.role || "",
      npub: row.npub,
      nip05: row.nip05,
      notes: row.notes,
      customFields: row.custom_fields ?? [],
    }));
  });

  useEffect(() => {
    setRows(folio.data ?? []);
  }, [folio.data]);

  useEffect(() => {
    setRolodex(rolodexLoad.data ?? []);
  }, [rolodexLoad.data]);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [deciderId, setDeciderId] = useState("All");
  const [requester, setRequester] = useState("All");
  const [draft, setDraft] = useState<Decision | null>(null);
  const [deleting, setDeleting] = useState<Decision | null>(null);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [responseNote, setResponseNote] = useState("");

  const requesters = useMemo(() => [...new Set(rows.map((r) => r.requesterNpub))], [rows]);
  const visible = useMemo(() => {
    return rows.filter((row) => {
      if (!matches(row.officeId)) return false;
      if (status !== "All" && row.status !== status) return false;
      if (deciderId !== "All" && row.deciderId !== deciderId) return false;
      if (requester !== "All" && row.requesterNpub !== requester) return false;
      return true;
    });
  }, [rows, status, deciderId, requester, matches]);
  const inspect = rows.find((r) => r.id === inspectId) ?? null;

  function persist(next: Decision[]) {
    setRows(next);
  }

  function nameOf(id: string): string {
    return rolodex.find((e) => e.id === id)?.name ?? id;
  }

  function npubOf(id: string): string {
    return rolodex.find((e) => e.id === id)?.npub ?? "";
  }

  function saveDraft() {
    if (!draft) return;
    const title = draft.title.trim();
    const question = draft.question.trim();
    if (!title || !question || !draft.deciderId) return;
    const cleaned: Decision = {
      ...draft,
      title,
      matter: draft.matter.trim(),
      question,
      due: draft.due.trim(),
      options: draft.options.map((o) => o.trim()).filter(Boolean),
    };
    const exists = rows.some((r) => r.id === cleaned.id);
    persist(exists ? rows.map((r) => (r.id === cleaned.id ? cleaned : r)) : [cleaned, ...rows]);
    setInspectId(cleaned.id);
    setDraft(null);
  }

  function respond(choice: "Approve" | "Decline" | "Defer") {
    if (!inspect || inspect.status !== "Pending") return;
    const statusMap = { Approve: "Approved", Decline: "Declined", Defer: "Deferred" } as const;
    persist(
      rows.map((row) =>
        row.id === inspect.id
          ? {
              ...row,
              status: statusMap[choice],
              responseChoice: choice,
              responseNote: responseNote.trim() || undefined,
              respondedAt: nowIso(),
              signedByNpub: npubOf(row.deciderId),
            }
          : row,
      ),
    );
    setResponseNote("");
  }

  function withdraw(id: string) {
    persist(
      rows.map((row) =>
        row.id === id
          ? { ...row, status: "Withdrawn", respondedAt: nowIso(), responseNote: row.responseNote ?? "Withdrawn." }
          : row,
      ),
    );
  }

  function remove(id: string) {
    persist(rows.filter((row) => row.id !== id));
    if (inspectId === id) setInspectId(null);
    if (draft?.id === id) setDraft(null);
  }

  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader
        title="Decisions"
        action={(
          <ActionButton action="add" accent
            onClick={() =>
              setDraft({
                ...emptyDraft(rolodex.filter((e) => matches(e.officeId)), scope === "all" ? (offices[0]?.id ?? "") : scope),
                requesterNpub: session.npub ?? "",
              })
            }
          >
            New
          </ActionButton>
        )}
      />
      {folio.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={folio.fault} onRetry={folio.retry} />} />
      ) : session.signedIn && prices.ready && !folio.data && !folio.failed ? (
        <FolioGhost lens={lens} />
      ) : null}

      {draft ? (
        <section className="card form-card" aria-label={rows.some((r) => r.id === draft.id) ? "Edit decision" : "New decision"}>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
            {rows.some((r) => r.id === draft.id) ? "Edit" : "New"}
          </h2>
          <div className="form-grid">
            <label>
              Title
              <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label>
              Matter
              <input className="field" value={draft.matter} onChange={(e) => setDraft({ ...draft, matter: e.target.value })} />
            </label>
            <label className="form-span">
              Question
              <textarea className="field" rows={2} value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} />
            </label>
            <label>
              Options
              <input
                className="field"
                value={draft.options.join(", ")}
                onChange={(e) => setDraft({ ...draft, options: e.target.value.split(",").map((s) => s.trim()) })}
              />
            </label>
            <label>
              Decider
              <select className="field" value={draft.deciderId} onChange={(e) => setDraft({ ...draft, deciderId: e.target.value })}>
                {rolodex.filter((entry) => matches(entry.officeId)).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} · {entry.role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Requester
              <input
                className="field mono"
                value={draft.requesterNpub}
                onChange={(e) => setDraft({ ...draft, requesterNpub: e.target.value })}
              />
            </label>
            <label>
              Urgency
              <select
                className="field"
                value={draft.urgency}
                onChange={(e) => setDraft({ ...draft, urgency: e.target.value as Decision["urgency"] })}
              >
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </label>
            <label>
              Due
              <input className="field" type="date" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} />
            </label>
            <label>
              Budget £
              <input
                className="field"
                inputMode="numeric"
                value={draft.budgetGbp ?? ""}
                onChange={(e) => setDraft({ ...draft, budgetGbp: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
            <label>
              Sats
              <input
                className="field"
                inputMode="numeric"
                value={draft.satsImpact ?? ""}
                onChange={(e) => setDraft({ ...draft, satsImpact: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
            <label>
              Delivery
              <select
                className="field"
                value={draft.delivery}
                onChange={(e) => setDraft({ ...draft, delivery: e.target.value as DeliveryPath })}
              >
                {DELIVERIES.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="card-actions" style={{ marginTop: "0.8rem" }}>
            <ActionButton action="save" accent onClick={saveDraft}>
              Save
            </ActionButton>
            <ActionButton action="close" onClick={() => setDraft(null)}>
              Cancel
            </ActionButton>
          </div>
        </section>
      ) : null}

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Queue
        </h2>
        <div className="nav-row" style={{ marginBottom: "0.7rem" }}>
          {STATUSES.map((s) => (
            <button key={s} type="button" className={status === s ? "chip chip-on" : "chip"} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="form-grid" style={{ marginBottom: "0.7rem" }}>
          <label>
            Decider
            <select className="field" value={deciderId} onChange={(e) => setDeciderId(e.target.value)}>
              <option value="All">All</option>
              {rolodex.filter((entry) => matches(entry.officeId)).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Requester
            <select className="field" value={requester} onChange={(e) => setRequester(e.target.value)}>
              <option value="All">All</option>
              {requesters.map((npub) => (
                <option key={npub} value={npub}>
                  {npub}
                </option>
              ))}
            </select>
          </label>
        </div>
        {folio.failed ? null : visible.length === 0 && folio.data ? (
          <EmptyState scene="falconer" title="No decisions on this folio yet." action={{ label: "New decision", onClick: () => setDraft({ ...emptyDraft(rolodex.filter((e) => matches(e.officeId)), scope === "all" ? (offices[0]?.id ?? "") : scope), requesterNpub: session.npub ?? "" }) }} />
        ) : (
        <TableShell classNames={TABLE_SHELL_COMPACT}>
          <thead>
            <tr>
              {crossOffice ? <th>Office</th> : null}
              <th>Title</th>
              <th>Status</th>
              <th>Decider</th>
              <th>Asked</th>
              <th className="num">Due</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id}>
                {crossOffice ? (
                  <td>
                    <OfficeBadge officeId={row.officeId} />
                  </td>
                ) : null}
                <td>
                  <button type="button" className="linkish" onClick={() => setInspectId(row.id)}>
                    {row.title}
                  </button>
                </td>
                <td>{row.status}</td>
                <td>{nameOf(row.deciderId)}</td>
                <td className="num">{formatStamp(row.requestedAt)}</td>
                <td className="num">{row.due || "—"}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
        )}
      </section>

      {inspect ? (
        <section className="card" style={{ padding: "0.9rem" }} aria-label="Decision detail">
          <div className="meta-row" style={{ marginBottom: "0.55rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
              {inspect.title}
            </h2>
            <span className="badge">{inspect.status}</span>
          </div>
          <p style={{ marginTop: 0 }}>{inspect.question}</p>
          <div className="audit">
            <div>
              <span className="muted">Who asked</span>
              <div className="mono">{inspect.requesterNpub}</div>
            </div>
            <div>
              <span className="muted">Who was asked</span>
              <div>
                {nameOf(inspect.deciderId)} · <span className="mono">{npubOf(inspect.deciderId)}</span>
              </div>
            </div>
            <div>
              <span className="muted">Requested</span>
              <div className="num">{formatStamp(inspect.requestedAt)}</div>
            </div>
            <div>
              <span className="muted">Responded</span>
              <div className="num">{formatStamp(inspect.respondedAt)}</div>
            </div>
            <div>
              <span className="muted">Matter</span>
              <div>{inspect.matter || "—"}</div>
            </div>
            <div>
              <span className="muted">Delivery</span>
              <div>{inspect.delivery}</div>
            </div>
            <div>
              <span className="muted">Choice</span>
              <div>{inspect.responseChoice ?? "—"}</div>
            </div>
            <div>
              <span className="muted">Note</span>
              <div>{inspect.responseNote ?? "—"}</div>
            </div>
          </div>
          {inspect.status === "Pending" ? (
            <div className="stack" style={{ marginTop: "0.8rem" }}>
              <label>
                Response note
                <input className="field" value={responseNote} onChange={(e) => setResponseNote(e.target.value)} />
              </label>
              <div className="card-actions">
                <button type="button" className="chip chip-accent" onClick={() => respond("Approve")}>
                  Approve
                </button>
                <button type="button" className="chip" onClick={() => respond("Decline")}>
                  Decline
                </button>
                <button type="button" className="chip" onClick={() => respond("Defer")}>
                  Defer
                </button>
              </div>
            </div>
          ) : null}
          <div className="nav-row" style={{ marginTop: "0.8rem" }}>
            {inspect.status === "Pending" ? (
              <ActionButton action="edit" label="Edit" onClick={() => setDraft({ ...inspect, options: [...inspect.options] })} />
            ) : null}
            {inspect.status === "Pending" ? (
              <button type="button" className="chip" onClick={() => withdraw(inspect.id)}>
                Withdraw
              </button>
            ) : null}
            <ActionButton action="delete" label="Delete" onClick={() => setDeleting(inspect)} />
          </div>
        </section>
      ) : null}
      {deleting ? (
        <DeleteDialog noun="decision" name={deleting.title} onDelete={async () => remove(deleting.id)} onClose={() => setDeleting(null)}>
          For now that is only on this screen: it comes back when the page reloads.
        </DeleteDialog>
      ) : null}
    </div>
  );
}
