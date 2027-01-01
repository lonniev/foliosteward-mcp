import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DATE_PRESET_IDS, clampPage, type SortDir } from "@tollbooth-dpyc/web";
import { PageControls, SortHeader, TableFilter, TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { VisibilityPicker, audiencePeople } from "../components/VaultAccess.tsx";
import { getByRef, listDocuments, listOfficeMembers, listPeople, saveDocument, type DocumentCitation, type LiveDocument } from "../lib/mcp.ts";
import {
  DOCUMENT_CATEGORIES,
  PIN_REMINDER,
  VAULT_UNREADY,
  downloadVaultFile,
  isPreviewable,
  sha256Hex,
  removeVaultFile,
  uploadVaultFile,
  vaultDateRange,
  type VaultDatePreset,
} from "../lib/vault.ts";
import { audienceLabel, signDocumentAttestation, signatureBadge, truncateNpub } from "../lib/documentSign.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { holdingHref } from "../lib/openHolding.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { useLens } from "../lens.tsx";
import {
  DATE_PRESET_LABELS,
  PAGE_CONTROLS,
  SORT_HEADER,
  TABLE_SHELL_COMPACT,
  VAULT_FILTER,
  pageFromOffset,
  sortRows,
} from "../lib/tableUi.ts";
import { DeleteDialog } from "../components/DeleteDialog.tsx";
import { ActionButton } from "../components/ActionButton.tsx";

const PAGE_SIZE = 20;
const DATE_PRESETS = DATE_PRESET_IDS.map((id) => ({ value: id, label: DATE_PRESET_LABELS[id] ?? id }));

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

/** Assets named in a table row before the rest are left to the file's details. */
const ROW_CITATIONS = 3;

const CITED_THROUGH: Record<string, string> = {
  document: "filed with this asset",
  display_photo: "display photo",
  service_record: "service record",
  policy: "insurance policy",
};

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
  const [offset, setOffset] = useState(0);
  const [sortCol, setSortCol] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [adding, setAdding] = useState(false);
  const [fault, setFault] = useState("");
  const [deleting, setDeleting] = useState<LiveDocument | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string; mime: string } | null>(null);
  const [moving, setMoving] = useState<LiveDocument | null>(null);
  const [movePath, setMovePath] = useState("");
  const [detail, setDetail] = useState<LiveDocument | null>(null);
  const [editVisibility, setEditVisibility] = useState<"office" | "selected">("office");
  const [editAllowed, setEditAllowed] = useState<string[]>([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  useEffect(() => {
    setOffset(0);
  }, [folder, officeId]);
  const dateRange = vaultDateRange(datePreset, dateFrom, dateTo);
  const filtersActive = Boolean(name.trim() || content.trim() || datePreset !== "any");
  const prices = usePriceSignals();
  const load = useFolioLoad(
    session.signedIn && Boolean(officeId) && prices.ready,
    `${officeId}:${folder}:${name}:${content}:${datePreset}:${dateFrom}:${dateTo}:${offset}`,
    () =>
      listDocuments(officeId, {
        folder_path: folder === "/" ? "" : folder,
        name: name.trim(),
        content: content.trim(),
        limit: PAGE_SIZE,
        offset,
        ...dateRange,
      }),
  );
  const members = useFolioLoad(session.signedIn && Boolean(officeId) && canWrite, officeId, () =>
    listOfficeMembers(officeId, "active", 0),
  );
  // Audience picker needs the office roster, not one table page. Cap at 100 rather than walking every page.
  const people = useFolioLoad(session.signedIn && Boolean(officeId) && canWrite, `${officeId}:people`, () =>
    listPeople(officeId, "", { limit: 100 }),
  );
  const audience = useMemo(
    () => audiencePeople(members.data?.members ?? [], people.data?.rows ?? []),
    [members.data, people.data],
  );
  const rows = load.data?.rows ?? [];
  const total = load.data?.total ?? 0;
  const folders = useMemo(() => {
    const found = new Set([...(load.data?.folders ?? []), ...DEFAULT_FOLDERS]);
    return [...found];
  }, [load.data]);
  const vaultReady = load.data?.vault_ready !== false;
  const visible = sortRows(
    rows,
    sortCol,
    sortDir,
    (row, col) => {
      if (col === "title") return row.title;
      if (col === "folder") return row.folder_path;
      if (col === "category") return row.category;
      if (col === "expires") return row.expires_at || "";
      return "";
    },
  );
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);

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
    // The list says whether a file is signed. Who signed it is on the full record.
    if (doc.ref && !doc.signatures && doc.signature_status && !doc.signature_status.unsigned) {
      void getByRef(doc.ref)
        .then(({ row }) => setDetail((current) => (row && current?.id === doc.id ? { ...current, signatures: row.signatures } : current)))
        .catch(() => undefined);
    }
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
      setDetail({ ...saved.document, cited_by: detail.cited_by });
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
      setDetail({ ...signed.document, cited_by: detail.cited_by });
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
          <ActionButton action="add" accent onClick={() => { setAdding(true); setFault(""); }}>
            Add file
          </ActionButton>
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
          <div role="search" aria-label="Filter files">
            <TableFilter
              searches={[
                {
                  value: name,
                  onSearch: (text) => {
                    setName(text);
                    setOffset(0);
                  },
                  placeholder: "Title or file",
                  label: "Name",
                },
                {
                  value: content,
                  onSearch: (text) => {
                    setContent(text);
                    setOffset(0);
                  },
                  placeholder: "Notes or tags",
                  label: "Content",
                },
              ]}
              dates={{
                from: dateFrom,
                to: dateTo,
                onFrom: (value) => {
                  setDateFrom(value);
                  setOffset(0);
                },
                onTo: (value) => {
                  setDateTo(value);
                  setOffset(0);
                },
                preset: datePreset,
                presets: DATE_PRESETS,
                onPreset: (value) => {
                  setDatePreset(value as VaultDatePreset);
                  setOffset(0);
                },
              }}
              onClear={() => {
                setName("");
                setContent("");
                setDatePreset("any");
                setDateFrom("");
                setDateTo("");
                setOffset(0);
              }}
              clearAlign="end"
              classNames={VAULT_FILTER}
            />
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
                <ActionButton action="save" accent onClick={() => void save()}>Save</ActionButton>
                <ActionButton action="close" onClick={() => { setAdding(false); setFault(""); setDraft(EMPTY_DRAFT); }}>Cancel</ActionButton>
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
                <ActionButton action="save" accent onClick={() => void move()}>Save</ActionButton>
                <ActionButton action="close" onClick={() => setMoving(null)}>Cancel</ActionButton>
              </div>
            </div>
          ) : null}
          {fault ? <p className="muted" role="alert">{fault}</p> : null}
          {load.failed ? (
            <FolioGhost lens={lens} banner={<FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />} />
          ) : session.signedIn && Boolean(officeId) && prices.ready && !load.data && !load.failed ? (
            <FolioGhost lens={lens} />
          ) : null}
          {!load.failed && visible.length === 0 && load.data ? (
            <EmptyState scene="manor" title={filtersActive ? "No files match these filters." : "No files in this folder yet."} />
          ) : null}
          {!load.failed && visible.length ? (
            <>
              <TableShell classNames={TABLE_SHELL_COMPACT}>
                <thead>
                  <tr>
                    <SortHeader label="Title" col="title" activeCol={sortCol} dir={sortDir} onSort={(col, dir) => { setSortCol(col); setSortDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <th>Assets</th>
                    <SortHeader label="Folder" col="folder" activeCol={sortCol} dir={sortDir} onSort={(col, dir) => { setSortCol(col); setSortDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Category" col="category" activeCol={sortCol} dir={sortDir} onSort={(col, dir) => { setSortCol(col); setSortDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Expires" col="expires" activeCol={sortCol} dir={sortDir} onSort={(col, dir) => { setSortCol(col); setSortDir(dir); }} initialDir="asc" classNames={{ ...SORT_HEADER, cell: "num" }} />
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
                        <td>
                          <CitedBy doc={doc} onMore={() => openDetail(doc)} />
                        </td>
                        <td className="vault-folder"><FolderPath path={doc.folder_path} /></td>
                        <td>{doc.category}</td>
                        <td className="num">{doc.expires_at || "—"}</td>
                        <td className="vault-actions">
                          <CardActions>
                            <ActionButton action="details" label="Details" onClick={() => openDetail(doc)} />
                            {isPreviewable(doc) || doc.file_url ? (
                              <ActionButton action="view" label="Open" onClick={() => void openPreview(doc)} />
                            ) : null}
                            {canWrite ? (
                              <>
                                <ActionButton action="move" label="Move" onClick={() => { setMoving(doc); setMovePath(doc.folder_path); }} />
                                <ActionButton action="delete" label="Delete" onClick={() => setDeleting(doc)} />
                              </>
                            ) : null}
                          </CardActions>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableShell>
              <PageControls
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPage={(next) => setOffset(next * PAGE_SIZE)}
                classNames={PAGE_CONTROLS}
              />
            </>
          ) : null}
          {detail ? (
            <div className="form-card vault-detail" aria-label="File details">
              <div className="meta-row">
                <strong>{detail.title}</strong>
                <CardActions>
                  <ActionButton action="close" label="Close" onClick={() => setDetail(null)} />
                </CardActions>
              </div>
              <div className="vault-pills">
                {audienceLabel(detail) ? <span className="badge">{audienceLabel(detail)}</span> : null}
                <span className={signatureBadge(detail).tone === "ok" ? "badge badge-ok" : signatureBadge(detail).tone === "warn" ? "badge badge-warn" : "badge"}>
                  {signatureBadge(detail).label}
                </span>
              </div>
              {detail.cited_by?.length ? (
                <ul className="vault-cites" aria-label="Assets that cite this file">
                  {detail.cited_by.map((item) => (
                    <li key={item.ref}>
                      <HoldingLink item={item} />
                      <span className="muted"> · {item.via.map((via) => CITED_THROUGH[via] ?? via).join(", ")}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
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
              ) : null}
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
                    <ActionButton action="save" accent onClick={() => void saveAccess()}>Save access</ActionButton>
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

/** A folder path that breaks after a slash, never inside a name. */
function FolderPath({ path = "" }: { path?: string }) {
  return path.split("/").map((part, index) => (
    <Fragment key={index}>{index ? <>/<wbr /></> : null}{part}</Fragment>
  ));
}

function HoldingLink({ item }: { item: DocumentCitation }) {
  return <Link to={holdingHref(item)}>{item.name}</Link>;
}

/** The assets that point at a file, each a link to the asset. */
function CitedBy({ doc, onMore }: { doc: LiveDocument; onMore: () => void }) {
  const cites = doc.cited_by ?? [];
  if (!cites.length) return <>—</>;
  const rest = cites.length - ROW_CITATIONS;
  return (
    <ul className="vault-cites">
      {cites.slice(0, ROW_CITATIONS).map((item) => (
        <li key={item.ref}><HoldingLink item={item} /></li>
      ))}
      {rest > 0 ? (
        <li><button type="button" className="table-sort" onClick={onMore}>and {rest} more</button></li>
      ) : null}
    </ul>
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
