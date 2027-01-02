import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { DATE_PRESET_IDS, clampPage, type SortDir } from "@tollbooth-dpyc/web";
import { PageControls, SortHeader, TableFilter, TableShell, tourTarget, useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { FolderSelect } from "../components/FolderSelect.tsx";
import { FolioDialog } from "../components/FolioDialog.tsx";
import { SpreadPager } from "../components/SpreadPager.tsx";
import { audiencePeople } from "../components/VaultAccess.tsx";
import { AddFileDialog, DropStrip } from "../components/VaultAdd.tsx";
import { FileDetails, FilePills, FileSpread, HoldingLink, ReplaceDialog } from "../components/VaultFile.tsx";
import {
  everyPage,
  folioFailureMessage,
  listDocuments,
  listOfficeMembers,
  listPeople,
  saveDocument,
  type DocumentPage,
  type LiveDocument,
} from "../lib/mcp.ts";
import { removeVaultFile, vaultDateRange, type VaultDatePreset } from "../lib/vault.ts";
import { folderTree } from "../lib/folderTree.ts";
import { forgetDisplayPhoto } from "../lib/propertyPhoto.ts";
import { useFileDrop, usePageDrop } from "../lib/useFileDrop.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { useMedia } from "../lib/useMedia.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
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
/** Room for the list and an open file side by side. Narrower than this, the file opens over the list. */
const SIDE_BY_SIDE = "(min-width: 64rem)";

const SORT_VALUE: Record<string, (row: LiveDocument) => string> = {
  title: (row) => row.title,
  category: (row) => row.category,
  expires: (row) => row.expires_at || "",
};

export default function Vault() {
  const { session } = useAppShell();
  const { scope, officeRole } = useOffice();
  const { lens, setLens } = useLens();
  const principal = lens === "principal";
  const officeId = scope === "all" ? "" : scope;
  const canWrite = officeId ? canManageMembers(officeRole(officeId)) : false;
  const sideBySide = useMedia(SIDE_BY_SIDE);
  const [folder, setFolder] = useState("/");
  const [query, setQuery] = useState("");
  const [datePreset, setDatePreset] = useState<VaultDatePreset>("any");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [sortCol, setSortCol] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [openId, setOpenId] = useState("");
  const [edits, setEdits] = useState<Record<string, LiveDocument>>({});
  const [adding, setAdding] = useState<{ file: File | null } | null>(null);
  const [replacing, setReplacing] = useState<{ doc: LiveDocument; file: File } | null>(null);
  const [deleting, setDeleting] = useState<LiveDocument | null>(null);
  const [moving, setMoving] = useState<LiveDocument | null>(null);
  const [fault, setFault] = useState("");

  useEffect(() => {
    setOffset(0);
  }, [folder, officeId, lens]);
  // The principal turns through files by hand and has no dates to set, so none may be at work unseen.
  const dateRange = principal ? {} : vaultDateRange(datePreset, dateFrom, dateTo);
  const filtersActive = Boolean(query.trim() || Object.keys(dateRange).length);
  const filters = { folder_path: folder === "/" ? "" : folder, q: query.trim(), ...dateRange };
  const load = useFolioLoad(
    session.signedIn && Boolean(officeId),
    `vault:${officeId}:${principal ? "every" : offset}:${JSON.stringify(filters)}`,
    async (): Promise<DocumentPage> => {
      if (!principal) return listDocuments(officeId, { ...filters, limit: PAGE_SIZE, offset });
      let first: DocumentPage | undefined;
      const rows = await everyPage(async (from) => {
        const next = await listDocuments(officeId, { ...filters, limit: 100, offset: from });
        first ??= next;
        return next;
      });
      return { ...first!, rows };
    },
  );
  const needsAudience = session.signedIn && Boolean(officeId) && canWrite && (Boolean(adding) || (!principal && Boolean(openId)));
  const members = useFolioLoad(needsAudience, `vault-members:${officeId}`, () => listOfficeMembers(officeId, "active", 0));
  // Audience picker needs the office roster, not one table page. Cap at 100 rather than walking every page.
  const people = useFolioLoad(needsAudience, `vault-people:${officeId}`, () => listPeople(officeId, "", { limit: 100 }));
  const audience = useMemo(
    () => audiencePeople(members.data?.members ?? [], people.data?.rows ?? []),
    [members.data, people.data],
  );
  // A saved record shows at once, until the list is read again.
  useEffect(() => { setEdits({}); }, [load.data]);
  const rows = useMemo(() => (load.data?.rows ?? []).map((row) => edits[row.id] ?? row), [load.data, edits]);
  const total = load.data?.total ?? 0;
  const folders = useMemo(() => [...new Set([...(load.data?.folders ?? []), ...DEFAULT_FOLDERS])], [load.data]);
  const folderPaths = useMemo(() => folderTree(folders).map((item) => item.path), [folders]);
  const vaultReady = load.data?.vault_ready !== false;
  const visible = sortRows(rows, sortCol, sortDir, (row, col) => SORT_VALUE[col]?.(row) ?? "");
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);

  // The principal always has a file in view; the steward has one once it is chosen.
  const found = rows.findIndex((row) => row.id === openId);
  const at = principal ? Math.max(0, found) : found;
  const doc = rows[at];

  const asking = Boolean(adding || replacing || deleting || moving);
  const canAdd = canWrite && Boolean(load.data) && !asking;
  const over = usePageDrop(canAdd && vaultReady, (files) => oneFile(files, (file) => setAdding({ file })));

  function oneFile(files: File[], use: (file: File) => void) {
    setFault(files.length > 1 ? "Drop one file at a time, so each can be given its own title and folder." : "");
    if (files.length === 1) use(files[0]);
  }
  function replace(target: LiveDocument, files: File[]) {
    oneFile(files, (file) => setReplacing({ doc: target, file }));
  }
  function remember(saved: LiveDocument) {
    const held = rows.find((row) => row.id === saved.id);
    setEdits((current) => ({ ...current, [saved.id]: { ...saved, cited_by: held?.cited_by, ref: saved.ref ?? held?.ref } }));
    load.retry();
  }

  async function rename(target: LiveDocument, title: string) {
    const saved = await saveDocument({
      office_id: target.office_id,
      doc_id: target.id,
      title,
      filename: target.filename,
      category: target.category,
    });
    // Files are listed by title, so this one may take another place in the list. Stay on it.
    setOpenId(target.id);
    remember(saved.document);
  }

  useFolioTour("vault", Boolean(officeId && load.data));

  if (!officeId) {
    return (
      <div className="page stack vault-page" data-lens={lens}>
        <PageHeader title="Vault" />
        <EmptyState scene="manor" title="Choose one family office to open the vault." />
      </div>
    );
  }

  const toolbar = (
    <div role="search" aria-label="Filter files" className="vault-toolbar" {...tourTarget("vault.find")}>
      <FolderSelect folders={folders} value={folder} onChange={setFolder} />
      <TableFilter
        search={{
          value: query,
          onSearch: (text) => { setQuery(text); setOffset(0); },
          placeholder: "Search",
          label: "Search files",
        }}
        dates={principal ? undefined : {
          from: dateFrom,
          to: dateTo,
          onFrom: (value) => { setDateFrom(value); setOffset(0); },
          onTo: (value) => { setDateTo(value); setOffset(0); },
          preset: datePreset,
          presets: DATE_PRESETS,
          onPreset: (value) => { setDatePreset(value as VaultDatePreset); setOffset(0); },
        }}
        onClear={() => {
          setQuery("");
          setDatePreset("any");
          setDateFrom("");
          setDateTo("");
          setOffset(0);
        }}
        clearAlign="end"
        classNames={VAULT_FILTER}
      />
    </div>
  );
  const strip = canWrite && load.data ? (
    <DropStrip over={over} vaultReady={vaultReady} onFile={(file) => oneFile([file], () => setAdding({ file }))} onLink={() => { setFault(""); setAdding({ file: null }); }} />
  ) : null;
  const notices = (
    <>
      {fault ? <p role="alert">{fault}</p> : null}
      {load.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />} />
      ) : session.signedIn && !load.data ? (
        <FolioGhost lens={lens} />
      ) : null}
      {load.data && rows.length === 0 ? (
        <EmptyState scene="manor" title={filtersActive ? "No files match these filters." : "No files in this folder yet."} />
      ) : null}
    </>
  );
  const sortHeader = (label: string, col: string, cell?: string) => (
    <SortHeader
      label={label}
      col={col}
      activeCol={sortCol}
      dir={sortDir}
      onSort={(next, dir) => { setSortCol(next); setSortDir(dir); }}
      initialDir="asc"
      classNames={cell ? { ...SORT_HEADER, cell } : SORT_HEADER}
    />
  );
  const details = doc && !principal ? (
    <FileDetails
      key={doc.id}
      doc={doc}
      canWrite={canWrite}
      audience={audience}
      onReplace={replace}
      onSaved={remember}
      onMove={() => setMoving(doc)}
      onDelete={() => setDeleting(doc)}
    />
  ) : null;

  return (
    <div className="page stack vault-page" data-lens={lens}>
      <PageHeader title="Vault" />
      {principal ? (
        <>
          {doc ? (
            <SpreadPager
              one="file"
              many="files"
              id={doc.id}
              name={doc.title}
              position={at + 1}
              total={rows.length}
              previous={rows[at - 1]?.title}
              next={rows[at + 1]?.title}
              onStep={(by) => setOpenId(rows[at + by]?.id ?? doc.id)}
              lead={toolbar}
            >
              <FileSpread
                doc={doc}
                canWrite={canWrite}
                onReplace={replace}
                onRename={(title) => rename(doc, title)}
                onManage={() => { setOpenId(doc.id); setLens("steward"); }}
              />
            </SpreadPager>
          ) : toolbar}
          {notices}
          {strip}
        </>
      ) : (
        <div className={details && sideBySide ? "vault-layout has-file" : "vault-layout"}>
          <section className="card vault-main" aria-label="Vault files">
            {toolbar}
            {strip}
            {notices}
            {visible.length ? (
              <>
                <TableShell classNames={TABLE_SHELL_COMPACT}>
                  <thead {...tourTarget("vault.list")}>
                    <tr>
                      {sortHeader("Title", "title")}
                      <th>Assets</th>
                      {sortHeader("Category", "category")}
                      {sortHeader("Expires", "expires", "num")}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => (
                      <FileRow
                        key={row.id}
                        doc={row}
                        open={row.id === doc?.id}
                        canReplace={canWrite && !row.file_url && !asking}
                        onOpen={() => setOpenId(row.id)}
                        onReplace={replace}
                      />
                    ))}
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
          </section>
          {details && sideBySide ? (
            <aside className="card vault-side" aria-label="File details">
              <div className="meta-row">
                <strong>{doc.title}</strong>
                <CardActions>
                  <ActionButton action="close" label="Close" onClick={() => setOpenId("")} />
                </CardActions>
              </div>
              {details}
            </aside>
          ) : null}
        </div>
      )}
      {details && !sideBySide ? createPortal(
        <FolioDialog title={doc.title} onClose={() => { if (!asking) setOpenId(""); }} storageKey="foliosteward:dialog-rect:vault-details">
          {details}
        </FolioDialog>,
        document.body,
      ) : null}
      {adding ? (
        <AddFileDialog
          officeId={officeId}
          file={adding.file}
          folder={folder}
          folders={folderPaths}
          audience={audience}
          vaultReady={vaultReady}
          onSaved={(id) => { setAdding(null); setOpenId(id); load.retry(); }}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {replacing ? (
        <ReplaceDialog
          doc={replacing.doc}
          file={replacing.file}
          onReplaced={(saved) => { forgetDisplayPhoto(saved.id); setOpenId(saved.id); remember(saved); }}
          onClose={() => setReplacing(null)}
        />
      ) : null}
      {moving ? (
        <MoveDialog
          doc={moving}
          folders={folderPaths}
          onMoved={(saved) => { setMoving(null); remember(saved); }}
          onClose={() => setMoving(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteDialog
          noun="file"
          name={deleting.title || deleting.filename}
          onDelete={async () => { await removeVaultFile(deleting); setOpenId(""); load.retry(); }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}

function MoveDialog({ doc, folders, onMoved, onClose }: {
  doc: LiveDocument;
  folders: string[];
  onMoved: (doc: LiveDocument) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState(doc.folder_path || "");
  const [fault, setFault] = useState("");
  async function save() {
    setFault("");
    try {
      const saved = await saveDocument({
        office_id: doc.office_id,
        doc_id: doc.id,
        folder_path: path.trim() || doc.folder_path,
        title: doc.title,
        filename: doc.filename,
        category: doc.category,
      });
      onMoved(saved.document);
    } catch (err) {
      setFault(folioFailureMessage(err, "The file could not be moved."));
    }
  }
  return createPortal(
    <FolioDialog
      title={`Move ${doc.title}`}
      onClose={onClose}
      storageKey="foliosteward:dialog-rect:vault-move"
      footer={(
        <div className="card-actions">
          <ActionButton action="close" onClick={onClose}>Cancel</ActionButton>
          <ActionButton action="save" accent onClick={() => void save()}>Save</ActionButton>
        </div>
      )}
    >
      <label className="vault-field">
        Folder
        <input className="field" list="vault-move-folders" value={path} onChange={(event) => setPath(event.target.value)} />
      </label>
      <datalist id="vault-move-folders">{folders.map((item) => <option key={item} value={item} />)}</datalist>
      {fault ? <p role="alert">{fault}</p> : null}
    </FolioDialog>,
    document.body,
  );
}

/** One file in the steward's list. Press it to open it; drop a file on it to replace it. */
function FileRow({ doc, open, canReplace, onOpen, onReplace }: {
  doc: LiveDocument;
  open: boolean;
  canReplace: boolean;
  onOpen: () => void;
  onReplace: (doc: LiveDocument, files: File[]) => void;
}) {
  const { over, dropProps } = useFileDrop(canReplace, (files) => onReplace(doc, files));
  const cites = doc.cited_by ?? [];
  return (
    <tr
      className={["vault-row", open && "is-open", over && "is-over"].filter(Boolean).join(" ")}
      aria-selected={open}
      onClick={(event) => { if (!(event.target as Element).closest("a, button")) onOpen(); }}
      {...dropProps}
    >
      <td>
        <div className="vault-title">
          <button type="button" className="vault-name" onClick={onOpen}>{doc.title}</button>
          <small className="muted">{over ? "Drop to replace this file" : (doc.folder_path || "").split("/").filter(Boolean).join(" / ")}</small>
          <FilePills doc={doc} />
        </div>
      </td>
      <td className="vault-concerns">
        {cites.length ? <HoldingLink item={cites[0]} /> : "—"}
        {cites.length > 1 ? <> <button type="button" className="table-sort" onClick={onOpen}>and {cites.length - 1} more</button></> : null}
      </td>
      <td>{doc.category}</td>
      <td className="num">{doc.expires_at || "—"}</td>
    </tr>
  );
}
