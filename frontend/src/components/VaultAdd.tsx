import { Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tourTarget } from "@tollbooth-dpyc/web/react";
import { ActionButton } from "./ActionButton.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { VisibilityPicker, type AudiencePerson } from "./VaultAccess.tsx";
import { signDocumentAttestation } from "../lib/documentSign.ts";
import { folioFailureMessage, saveDocument } from "../lib/mcp.ts";
import { DOCUMENT_CATEGORIES, MAX_UPLOAD_BYTES, PIN_REMINDER, TOO_LARGE, VAULT_UNREADY, sha256Hex, uploadVaultFile } from "../lib/vault.ts";

/** A slim strip that takes a dropped file, or opens the picker for one. */
export function DropStrip({ over, vaultReady, onFile, onLink }: {
  over: boolean;
  vaultReady: boolean;
  onFile: (file: File) => void;
  onLink: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={over ? "drop-strip is-over" : "drop-strip"} role="group" aria-label="Add a file" {...tourTarget("vault.add")}>
      <Upload aria-hidden size={18} strokeWidth={1.5} />
      {over ? <span>Drop to add this file</span> : (
        <span>
          {vaultReady ? (
            <>Drop a file here, <button type="button" onClick={() => input.current?.click()}>choose one</button>, or </>
          ) : "File storage is not ready yet. You can "}
          <button type="button" onClick={onLink}>add a link</button>
        </span>
      )}
      <input
        ref={input}
        type="file"
        hidden
        aria-label="File to add"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </div>
  );
}

/** Names a new file or link and files it. */
export function AddFileDialog({ officeId, file, folder, folders, audience, vaultReady, onSaved, onClose }: {
  officeId: string;
  /** Left out, the record is a link. */
  file: File | null;
  folder: string;
  folders: string[];
  audience: AudiencePerson[];
  vaultReady: boolean;
  onSaved: (docId: string) => void;
  onClose: () => void;
}) {
  const known = useId();
  const [draft, setDraft] = useState({
    title: "",
    category: "other",
    folder: folder === "/" ? "/Unfiled" : folder,
    file_url: "",
    expires_at: "",
    visibility: "office" as "office" | "selected",
    allowed_npubs: [] as string[],
    sign: false,
  });
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  // A record made before its upload failed is finished on the next try, not made twice.
  const made = useRef("");
  const put = (change: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...change }));
  useEffect(() => {
    if (file) put({ title: file.name.replace(/\.[^.]+$/, "") });
  }, [file]);

  async function save() {
    const title = draft.title.trim();
    const link = draft.file_url.trim();
    if (!title) return setFault("Give it a title.");
    if (!file && !/^https?:\/\//i.test(link)) return setFault("Give a link that starts with https://");
    if (file && !vaultReady) return setFault(VAULT_UNREADY);
    if (file && file.size > MAX_UPLOAD_BYTES) return setFault(TOO_LARGE);
    setBusy(true);
    setFault("");
    try {
      const sha256 = file ? await sha256Hex(file) : "";
      let { document } = await saveDocument({
        office_id: officeId,
        ...(made.current ? { doc_id: made.current } : {}),
        title,
        filename: file?.name || title,
        category: draft.category,
        folder_path: draft.folder.trim() || "/Unfiled",
        file_url: file ? "" : link,
        expires_at: draft.expires_at,
        mime_type: file?.type || "",
        sha256,
        visibility: draft.visibility,
        allowed_npubs: draft.visibility === "selected" ? draft.allowed_npubs : [],
      });
      made.current = document.id;
      if (file) document = await uploadVaultFile({ ...document, sha256 }, file);
      if (draft.sign && file) {
        await saveDocument({ office_id: officeId, doc_id: document.id, signature_event: await signDocumentAttestation(document) });
      }
      onSaved(document.id);
    } catch (err) {
      setFault(folioFailureMessage(err, "The file could not be saved."));
      setBusy(false);
    }
  }

  return createPortal(
    <FolioDialog
      title={file ? "Add file" : "Add link"}
      onClose={() => { if (!busy) onClose(); }}
      storageKey="foliosteward:dialog-rect:vault-add"
      footer={(
        <div className="card-actions">
          <ActionButton action="close" disabled={busy} onClick={onClose}>Cancel</ActionButton>
          <ActionButton action="save" accent disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</ActionButton>
        </div>
      )}
    >
      <div className="stack">
        {file ? <p className="vault-chosen"><strong>{file.name}</strong></p> : null}
        <div className="form-grid">
          <label>
            Title
            <input className="field" value={draft.title} onChange={(event) => put({ title: event.target.value })} />
          </label>
          {file ? null : (
            <label>
              Link
              <input className="field" type="url" value={draft.file_url} onChange={(event) => put({ file_url: event.target.value })} placeholder="https://" />
            </label>
          )}
          <label>
            Category
            <select className="field" value={draft.category} onChange={(event) => put({ category: event.target.value })}>
              {DOCUMENT_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            Folder
            <input className="field" list={known} value={draft.folder} onChange={(event) => put({ folder: event.target.value })} />
          </label>
          <label>
            Expires
            <input className="field" type="date" value={draft.expires_at} onChange={(event) => put({ expires_at: event.target.value })} />
          </label>
        </div>
        <datalist id={known}>{folders.map((path) => <option key={path} value={path} />)}</datalist>
        <details className="vault-more">
          <summary>Access{file ? " and signature" : ""}</summary>
          <VisibilityPicker
            visibility={draft.visibility}
            allowed={draft.allowed_npubs}
            people={audience}
            onVisibility={(visibility) => put({ visibility })}
            onAllowed={(allowed_npubs) => put({ allowed_npubs })}
          />
          {file ? (
            <label className="vault-person">
              <input type="checkbox" checked={draft.sign} onChange={(event) => put({ sign: event.target.checked })} />
              <span>Sign this document</span>
            </label>
          ) : null}
        </details>
        <p className="muted">{PIN_REMINDER}</p>
        {fault ? <p role="alert">{fault}</p> : null}
      </div>
    </FolioDialog>,
    document.body,
  );
}
