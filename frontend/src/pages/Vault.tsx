import { useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { listDocuments, saveDocument, type LiveDocument } from "../lib/mcp.ts";
import {
  DOCUMENT_CATEGORIES,
  PIN_REMINDER,
  VAULT_UNREADY,
  downloadVaultFile,
  isPreviewable,
  removeVaultFile,
  uploadVaultFile,
  vaultDateRange,
  type VaultDatePreset,
} from "../lib/vault.ts";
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
  const [draft, setDraft] = useState({
    title: "",
    category: "other",
    file_url: "",
    expires_at: "",
    file: null as File | null,
  });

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
  const rows = load.data?.rows ?? [];
  const folders = useMemo(() => {
    const found = new Set([...(load.data?.folders ?? []), ...DEFAULT_FOLDERS]);
    return [...found];
  }, [load.data]);
  const vaultReady = load.data?.vault_ready !== false;
  const visible = rows.filter((row) => folder === "/" || row.folder_path === folder || row.folder_path.startsWith(`${folder}/`));

  async function save() {
    setFault("");
    const title = draft.title.trim() || draft.file?.name || "";
    if (!title || !officeId) return;
    try {
      const saved = await saveDocument({
        office_id: officeId,
        title,
        filename: draft.file?.name || title,
        category: draft.category,
        folder_path: folder === "/" ? "/Unfiled" : folder,
        file_url: draft.file_url.trim(),
        expires_at: draft.expires_at,
        mime_type: draft.file?.type || "",
      });
      if (draft.file) {
        if (!vaultReady) throw new Error(VAULT_UNREADY);
        await uploadVaultFile(saved.document, draft.file);
      }
      setAdding(false);
      setDraft({ title: "", category: "other", file_url: "", expires_at: "", file: null });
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
    setDraft({ title: file.name, category: "other", file_url: "", expires_at: "", file });
    setAdding(true);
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
                  <input className="field" type="file" onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null, title: draft.title || e.target.files?.[0]?.name || "" })} />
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
                <button type="button" className="chip chip-accent" onClick={() => void save()}>Save</button>
                <button type="button" className="chip" onClick={() => { setAdding(false); setFault(""); }}>Cancel</button>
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
                  {visible.map((doc) => (
                    <tr key={doc.id}>
                      <td>{doc.title}</td>
                      <td>{doc.folder_path}</td>
                      <td>{doc.category}</td>
                      <td className="num">{doc.expires_at || "—"}</td>
                      <td>
                        <CardActions>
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
                  ))}
                </tbody>
              </table>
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
