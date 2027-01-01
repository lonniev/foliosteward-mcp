import { useState } from "react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { CardActions } from "./CardActions.tsx";
import { listDocuments, saveDocument, type LiveDocument } from "../lib/mcp.ts";
import {
  DOCUMENT_CATEGORIES,
  PIN_REMINDER,
  VAULT_UNREADY,
  downloadVaultFile,
  folderForRecord,
  isPreviewable,
  removeVaultFile,
  uploadVaultFile,
} from "../lib/vault.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { DeleteDialog } from "./DeleteDialog.tsx";
import { ActionButton } from "./ActionButton.tsx";

export function AttachmentsPanel({
  officeId,
  subjectRef,
  kind,
  name,
  year,
  canWrite,
  preloaded,
}: {
  officeId: string;
  subjectRef: string;
  kind: string;
  name: string;
  year?: number;
  canWrite: boolean;
  preloaded?: Awaited<ReturnType<typeof listDocuments>> | null;
}) {
  const [adding, setAdding] = useState(false);
  const [fault, setFault] = useState("");
  const [deleting, setDeleting] = useState<LiveDocument | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string; mime: string } | null>(null);
  const [draft, setDraft] = useState({
    title: "",
    category: "other",
    file_url: "",
    expires_at: "",
    notes: "",
    file: null as File | null,
  });
  const fetched = useFolioLoad(Boolean(officeId && subjectRef) && preloaded === undefined, `attachments:${officeId}:${subjectRef}`, () =>
    listDocuments(officeId, { subject_ref: subjectRef }),
  );
  const load = preloaded !== undefined
    ? { data: preloaded, failed: false, fault: null, message: "", loading: false, retry: fetched.retry }
    : fetched;
  const rows = load.data?.rows ?? [];
  const vaultReady = load.data?.vault_ready !== false;

  async function save() {
    setFault("");
    const title = draft.title.trim() || draft.file?.name || "";
    if (!title) return;
    try {
      const saved = await saveDocument({
        office_id: officeId,
        subject_ref: subjectRef,
        title,
        filename: draft.file?.name || title,
        category: draft.category,
        folder_path: folderForRecord(kind, name, year),
        file_url: draft.file_url.trim(),
        expires_at: draft.expires_at,
        notes: draft.notes,
        mime_type: draft.file?.type || "",
      });
      if (draft.file) {
        if (!vaultReady) throw new Error(VAULT_UNREADY);
        await uploadVaultFile(saved.document, draft.file);
      }
      setAdding(false);
      setDraft({ title: "", category: "other", file_url: "", expires_at: "", notes: "", file: null });
      load.retry();
    } catch (err) {
      setFault(err instanceof Error ? err.message : "The file could not be saved.");
    }
  }

  async function openPreview(doc: LiveDocument) {
    setFault("");
    try {
      if (doc.file_url && !doc.r2_key) {
        setPreview({ title: doc.title, url: doc.file_url, mime: doc.mime_type || "" });
        return;
      }
      const blob = await downloadVaultFile(doc);
      setPreview({ title: doc.title, url: URL.createObjectURL(blob), mime: blob.type || doc.mime_type || "" });
    } catch (err) {
      setFault(err instanceof Error ? err.message : "The file could not be opened.");
    }
  }

  return (
    <div className="attachments" aria-label={`Files for ${name}`}>
      <div className="kicker">Files</div>
      {adding ? (
        <div className="form-card" aria-label="Add file">
          <p className="muted">{PIN_REMINDER}</p>
          {!vaultReady ? <p className="muted">{VAULT_UNREADY}</p> : null}
          <div className="form-grid">
            <label>
              Title
              <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label>
              Category
              <select className="field" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                {DOCUMENT_CATEGORIES.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              File
              <input
                className="field"
                type="file"
                onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null, title: draft.title || e.target.files?.[0]?.name || "" })}
              />
            </label>
            <label>
              Link
              <input className="field" value={draft.file_url} onChange={(e) => setDraft({ ...draft, file_url: e.target.value })} placeholder="https://" />
            </label>
            <label>
              Expires
              <input className="field" type="date" value={draft.expires_at} onChange={(e) => setDraft({ ...draft, expires_at: e.target.value })} />
            </label>
          </div>
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <ActionButton action="save" accent onClick={() => void save()}>Save</ActionButton>
            <ActionButton action="close" onClick={() => { setAdding(false); setFault(""); }}>Cancel</ActionButton>
          </div>
        </div>
      ) : null}
      {fault ? <p className="muted" role="alert">{fault}</p> : null}
      {load.failed ? <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} /> : null}
      {!load.failed && rows.length === 0 && load.data ? (
        <EmptyState scene="oak" title="No files on this record yet." />
      ) : null}
      {!load.failed && rows.length ? (
        <ul className="attach-list">
          {rows.map((doc) => (
            <li key={doc.id} className="attach-row">
              <div>
                <strong>{doc.title}</strong>
                <div className="muted">{doc.category}{doc.expires_at ? ` · ${doc.expires_at}` : ""}</div>
              </div>
              <CardActions>
                {isPreviewable(doc) || doc.file_url ? (
                  <ActionButton action="view" label="Open" onClick={() => void openPreview(doc)} />
                ) : null}
                {canWrite ? (
                  <ActionButton action="delete" label="Delete" onClick={() => setDeleting(doc)} />
                ) : null}
              </CardActions>
            </li>
          ))}
        </ul>
      ) : null}
      {canWrite && !adding ? (
        <CardActions>
          <ActionButton action="add" onClick={() => { setAdding(true); setFault(""); }}>Add file</ActionButton>
        </CardActions>
      ) : null}
      {deleting ? (
        <DeleteDialog
          noun="file"
          name={deleting.title || deleting.filename}
          onDelete={async () => { await removeVaultFile(deleting); load.retry(); }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
      {preview ? (
        <div className="vault-preview" aria-label="Preview">
          <div className="meta-row">
            <strong>{preview.title}</strong>
            <CardActions>
              <ActionButton action="close" label="Close" onClick={() => setPreview(null)} />
            </CardActions>
          </div>
          {preview.mime.startsWith("image/") ? (
            <img src={preview.url} alt={preview.title} />
          ) : (
            <iframe title={preview.title} src={preview.url} />
          )}
        </div>
      ) : null}
    </div>
  );
}
