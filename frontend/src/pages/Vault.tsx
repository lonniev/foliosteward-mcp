import { useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { VisibilityPicker, audiencePeople } from "../components/VaultAccess.tsx";
import { listDocuments, listOfficeMembers, listPeople, saveDocument, type LiveDocument } from "../lib/mcp.ts";
import {
  DOCUMENT_CATEGORIES,
  PIN_REMINDER,
  VAULT_UNREADY,
  downloadVaultFile,
  isPreviewable,
  removeVaultFile,
  sha256Hex,
  uploadVaultFile,
  vaultDateRange,
  type VaultDatePreset,
} from "../lib/vault.ts";
import { audienceLabel, signDocumentAttestation, signatureBadge, truncateNpub } from "../lib/documentSign.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { useLens } from "../lens.tsx";

const DEFAULT_FOLDERS = ["/Properties", "/Insurance", "/Vendors/COIs", "/Tax & CPA"];

function childFolders(folders: string[], current: string): string[] {
  const prefix = current === "/" ? "/" : `${current.replace(/\/$/, "")}/`;
  const kids = new Set<string>();
  for (const folder of folders) {
    if (folder === current) continue;
    if (current !== "/" && !folder.startsWith(prefix) && folder !== current) continue;
    if (current === "/" && folder === "/") continue;
    const rest = current === "/" ? folder.slice(1) : folder.slice(prefix.length);
    const next = rest.split("/").filter(Boolean)[0];
    if (!next) continue;
    kids.add(current === "/" ? `/${next}` : `${current.replace(/\/$/, "")}/${next}`);
  }
  return [...kids].sort();
}

const EMPTY_DRAFT = {
  title: "",
  category: "other",
  file_url: "",
  expires_at: "",
  file: null as File | null,
  sha256: "",
  visibility: "office" as "office" | "selected",
  allowed_npubs: [] as string[],
  sign: false,
};

export default function Vault() {
  const { session } = useAppShell();
  const { scope, officeRole } = useOffice();
  const { lens } = useLens();
  const officeId = scope === "all" ? "" : scope;
  const canWrite = officeId ? canManageMembers(officeRole(officeId)) : false;
  const [folder, setFolder] = useState("/");
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [datePreset, setDatePreset] = useState<VaultDatePreset>("any");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [adding, setAdding] = useState(false);
  const [fault, setFault] = useState("");
  const [preview, setPreview] = useState<{ title: string; url: string; mime: string } | null>(null);
  const [moving, setMoving] = useState<LiveDocument | null>(null);
  const [movePath, setMovePath] = useState("");
  const [detail, setDetail] = useState<LiveDocument | null>(null);
  const [editVisibility, setEditVisibility] = useState<"office" | "selected">("office");
  const [editAllowed, setEditAllowed] = useState<string[]>([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  const dateRange = vaultDateRange(datePreset, dateFrom, dateTo);
  const filtersActive = Boolean(name.trim() || content.trim() || datePreset !== "any");
  const load = useFolioLoad(
    session.signedIn && Boolean(officeId),
    `${officeId}:${folder}:${name}:${content}:${datePreset}:${dateFrom}:${dateTo}`,
    () =>
      listDocuments(officeId, {
        folder_path: folder === "/" ? "" : folder,
        name: name.trim(),
        content: content.trim(),
        ...dateRange,
      }),
  );
  const members = useFolioLoad(session.signedIn && Boolean(officeId) && canWrite, officeId, () =>
    listOfficeMembers(officeId, "active", 0),
  );
  const people = useFolioLoad(session.signedIn && Boolean(officeId) && canWrite, `${officeId}:people`, () =>
    listPeople(officeId),
  );
  const audience = useMemo(
    () => audiencePeople(members.data?.members ?? [], people.data?.rows ?? []),
    [members.data, people.data],
  );
  const rows = load.data?.rows ?? [];
  const folders = useMemo(() => {
    const found = new Set([...(load.data?.folders ?? []), ...DEFAULT_FOLDERS]);
    return [...found];
  }, [load.data]);
  const vaultReady = load.data?.vault_ready !== false;
  const visible = rows.filter((row) => folder === "/" || row.folder_path === folder || row.folder_path.startsWith(`${folder}/`));

  async function pickFile(file: File | null) {
    if (!file) {
      setDraft((current) => ({ ...current, file: null, sha256: "" }));
      return;
    }
    const sha256 = await sha256Hex(file);
    setDraft((current) => ({
      ...current,
      file,
      sha256,
      title: current.title || file.name,
    }));
  }

  async function signAndSave(doc: LiveDocument) {
    const signed = await signDocumentAttestation(doc);
    return saveDocument({
      office_id: doc.office_id,
      doc_id: doc.id,
      signature_event: signed,
    });
  }

  async function save() {
    setFault("");
    const title = draft.title.trim() || draft.file?.name || "";
    if (!title || !officeId) return;
    try {
      const sha256 = draft.file ? (draft.sha256 || await sha256Hex(draft.file)) : draft.sha256;
      const saved = await saveDocument({
        office_id: officeId,
        title,
        filename: draft.file?.name || title,
        category: draft.category,
        folder_path: folder === "/" ? "/Unfiled" : folder,
        file_url: draft.file_url.trim(),
        expires_at: draft.expires_at,
        mime_type: draft.file?.type || "",
        sha256,
        visibility: draft.visibility,
        allowed_npubs: draft.visibility === "selected" ? draft.allowed_npubs : [],
      });
      let document = saved.document;
      if (draft.file) {
        if (!vaultReady) throw new Error(VAULT_UNREADY);
        document = await uploadVaultFile({ ...document, sha256: sha256 || document.sha256 }, draft.file);
      }
      if (draft.sign) {
        const signed = await signAndSave(document);
        document = signed.document;
      }
      setAdding(false);
      setDraft(EMPTY_DRAFT);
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

  function openDetail(doc: LiveDocument) {
    setDetail(doc);
    setEditVisibility(doc.visibility === "selected" ? "selected" : "office");
    setEditAllowed(doc.allowed_npubs ?? []);
    setFault("");
  }

  async function saveAccess() {
    if (!detail) return;
    setFault("");
    try {
      const saved = await saveDocument({
        office_id: detail.office_id,
        doc_id: detail.id,
        title: detail.title,
        filename: detail.filename,
        category: detail.category,
        visibility: editVisibility,
        allowed_npubs: editVisibility === "selected" ? editAllowed : [],
      });
      setDetail(saved.document);
      load.retry();
    } catch (err) {
      setFault(err instanceof Error ? err.message : "Access could not be saved.");
    }
  }

  async function signDetail() {
    if (!detail) return;
    setFault("");
    try {
      const signed = await signAndSave(detail);
      setDetail(signed.document);
      load.retry();
    } catch (err) {
      setFault(err instanceof Error ? err.message : "The document could not be signed.");
    }
  }

  async function move() {
    if (!moving) return;
    setFault("");
    try {
      await saveDocument({
        office_id: moving.office_id,
        doc_id: moving.id,
        folder_path: movePath || moving.folder_path,
        title: moving.title,
        filename: moving.filename,
        category: moving.category,
      });
      setMoving(null);
      load.retry();
    } catch (err) {
      setFault(err instanceof Error ? err.message : "The file could not be moved.");
    }
  }

  function onDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file || !canWrite) return;
    setDraft({ ...EMPTY_DRAFT, title: file.name, file });
    setAdding(true);
    void pickFile(file);
  }

  if (!officeId) {
    return (
      <div className="page stack">
        <PageHeader title="Vault" />
        <EmptyState scene="manor" title="Choose one family office to open the vault." />
      </div>
    );
  }

  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader
        title="Vault"
        action={canWrite ? (
          <button type="button" className="chip chip-accent" onClick={() => { setAdding(true); setFault(""); }}>
            Add file
          </button>
        ) : null}
      />
      <div className="vault-layout">
        <nav className="vault-tree" aria-label="Folders">
          <button type="button" className={folder === "/" ? "chip chip-on" : "chip"} onClick={() => setFolder("/")}>
            All files
          </button>
          {childFolders(folders, "/").map((path) => (
            <FolderBranch key={path} path={path} current={folder} folders={folders} onPick={setFolder} />
          ))}
        </nav>
        <section
          className="card vault-main"
          onDragOver={(event) => event.preventDefault()}
          onDrop={onDrop}
          aria-label="Vault files"
        >
          <div className="vault-filters" role="search" aria-label="Filter files">
            <label className="vault-filter">
              Name
              <input
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Title or file"
                aria-label="Name"
              />
            </label>
            <label className="vault-filter vault-filter-date">
              Date
              <select
                className="field"
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as VaultDatePreset)}
                aria-label="Date"
              >
                <option value="any">Any time</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="year">This year</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            {datePreset === "custom" ? (
              <>
                <label className="vault-filter vault-filter-day">
                  From
                  <input className="field" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From" />
                </label>
                <label className="vault-filter vault-filter-day">
                  To
                  <input className="field" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To" />
                </label>
              </>
            ) : null}
            <label className="vault-filter">
              Content
              <input
                className="field"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Notes or tags"
                aria-label="Content"
              />
            </label>
            {filtersActive ? (
              <button
                type="button"
                className="chip vault-filter-clear"
                onClick={() => {
                  setName("");
                  setContent("");
                  setDatePreset("any");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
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
                  <input className="field" type="file" onChange={(e) => void pickFile(e.target.files?.[0] ?? null)} />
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
              <VisibilityPicker
                visibility={draft.visibility}
                allowed={draft.allowed_npubs}
                people={audience}
                onVisibility={(visibility) => setDraft({ ...draft, visibility })}
                onAllowed={(allowed_npubs) => setDraft({ ...draft, allowed_npubs })}
              />
              <label className="vault-person" style={{ marginTop: "0.6rem" }}>
                <input
                  type="checkbox"
                  checked={draft.sign}
                  onChange={(e) => setDraft({ ...draft, sign: e.target.checked })}
                />
                <span>Sign this document</span>
              </label>
              <div className="card-actions" style={{ marginTop: "0.7rem" }}>
                <button type="button" className="chip chip-accent" onClick={() => void save()}>Save</button>
                <button type="button" className="chip" onClick={() => { setAdding(false); setFault(""); setDraft(EMPTY_DRAFT); }}>Cancel</button>
              </div>
            </div>
          ) : null}
          {moving ? (
            <div className="form-card" aria-label="Move file">
              <label>
                Folder
                <input className="field" value={movePath} onChange={(e) => setMovePath(e.target.value)} />
              </label>
              <div className="card-actions" style={{ marginTop: "0.7rem" }}>
                <button type="button" className="chip chip-accent" onClick={() => void move()}>Save</button>
                <button type="button" className="chip" onClick={() => setMoving(null)}>Cancel</button>
              </div>
            </div>
          ) : null}
          {fault ? <p className="muted" role="alert">{fault}</p> : null}
          {load.failed ? (
            <>
              <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />
              <FolioGhost lens={lens} />
            </>
          ) : null}
          {!load.failed && visible.length === 0 && load.data ? (
            <EmptyState scene="manor" title={filtersActive ? "No files match these filters." : "No files in this folder yet."} />
          ) : null}
          {!load.failed && visible.length ? (
            <div className="table-wrap">
              <table className="data data-compact">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Folder</th>
                    <th>Category</th>
                    <th className="num">Expires</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((doc) => {
                    const badge = signatureBadge(doc);
                    const audienceText = audienceLabel(doc);
                    return (
                      <tr key={doc.id}>
                        <td>
                          <div className="vault-title">
                            <span>{doc.title}</span>
                            <div className="vault-pills">
                              {audienceText ? <span className="badge">{audienceText}</span> : null}
                              <span className={badge.tone === "ok" ? "badge badge-ok" : badge.tone === "warn" ? "badge badge-warn" : "badge"}>
                                {badge.label}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>{doc.folder_path}</td>
                        <td>{doc.category}</td>
                        <td className="num">{doc.expires_at || "—"}</td>
                        <td>
                          <CardActions>
                            <button type="button" className="chip" onClick={() => openDetail(doc)}>Details</button>
                            {isPreviewable(doc) || doc.file_url ? (
                              <button type="button" className="chip" onClick={() => void openPreview(doc)}>Open</button>
                            ) : null}
                            {canWrite ? (
                              <>
                                <button type="button" className="chip" onClick={() => { setMoving(doc); setMovePath(doc.folder_path); }}>Move</button>
                                <button type="button" className="chip" onClick={() => void removeVaultFile(doc).then(() => load.retry())}>Delete</button>
                              </>
                            ) : null}
                          </CardActions>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          {detail ? (
            <div className="form-card vault-detail" aria-label="File details">
              <div className="meta-row">
                <strong>{detail.title}</strong>
                <CardActions>
                  <button type="button" className="chip" onClick={() => setDetail(null)}>Close</button>
                </CardActions>
              </div>
              <div className="vault-pills">
                {audienceLabel(detail) ? <span className="badge">{audienceLabel(detail)}</span> : null}
                <span className={signatureBadge(detail).tone === "ok" ? "badge badge-ok" : signatureBadge(detail).tone === "warn" ? "badge badge-warn" : "badge"}>
                  {signatureBadge(detail).label}
                </span>
              </div>
              {detail.sha256 ? <p className="muted">Fingerprint {detail.sha256.slice(0, 12)}</p> : null}
              {(detail.signatures ?? []).length ? (
                <ul className="attach-list">
                  {(detail.signatures ?? []).map((item) => (
                    <li key={`${item.signer_npub}:${item.sha256}:${item.id || ""}`} className="attach-row">
                      <div>
                        <strong>{truncateNpub(item.signer_npub)}</strong>
                        <div className="muted">
                          {item.signed_at ? String(item.signed_at) : ""}
                          {item.sha256 ? ` · ${item.sha256.slice(0, 12)}` : ""}
                          {item.stale ? " · File changed since signed" : item.valid ? " · Verified" : ""}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Unsigned</p>
              )}
              {canWrite ? (
                <>
                  <VisibilityPicker
                    visibility={editVisibility}
                    allowed={editAllowed}
                    people={audience}
                    onVisibility={setEditVisibility}
                    onAllowed={setEditAllowed}
                  />
                  <div className="card-actions">
                    <button type="button" className="chip chip-accent" onClick={() => void saveAccess()}>Save access</button>
                  </div>
                </>
              ) : null}
              {detail.sha256 ? (
                <div className="card-actions">
                  <button type="button" className="chip" onClick={() => void signDetail()}>Sign document</button>
                </div>
              ) : null}
            </div>
          ) : null}
          {preview ? (
            <div className="vault-preview" aria-label="Preview">
              <div className="meta-row">
                <strong>{preview.title}</strong>
                <CardActions>
                  <button type="button" className="chip" onClick={() => setPreview(null)}>Close</button>
                </CardActions>
              </div>
              {preview.mime.startsWith("image/") || preview.url.match(/\.(png|jpe?g|gif|webp)(\?|$)/i) ? (
                <img src={preview.url} alt={preview.title} />
              ) : (
                <iframe title={preview.title} src={preview.url} />
              )}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function FolderBranch({
  path,
  current,
  folders,
  onPick,
}: {
  path: string;
  current: string;
  folders: string[];
  onPick: (path: string) => void;
}) {
  const kids = childFolders(folders, path);
  return (
    <div className="vault-branch">
      <button type="button" className={current === path ? "chip chip-on" : "chip"} onClick={() => onPick(path)}>
        {path.split("/").filter(Boolean).slice(-1)[0]}
      </button>
      {kids.map((child) => (
        <FolderBranch key={child} path={child} current={current} folders={folders} onPick={onPick} />
      ))}
    </div>
  );
}
