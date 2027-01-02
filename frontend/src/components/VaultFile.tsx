import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ActionButton } from "./ActionButton.tsx";
import { CardActions } from "./CardActions.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { SpreadName } from "./SpreadName.tsx";
import { VisibilityPicker, type AudiencePerson } from "./VaultAccess.tsx";
import { FirstPage, useOpenFile } from "./VaultPreview.tsx";
import { parseIsoDate } from "../lib/schedule.ts";
import { audienceLabel, signDocumentAttestation, signatureBadge, truncateNpub } from "../lib/documentSign.ts";
import { everyPage, folioFailureMessage, getByRef, listPolicies, saveDocument, type DocumentCitation, type LiveDocument } from "../lib/mcp.ts";
import { holdingHref } from "../lib/openHolding.ts";
import { policyFacts } from "../lib/policies.ts";
import { useFileDrop } from "../lib/useFileDrop.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { isLinkOnly, replaceVaultFile } from "../lib/vault.ts";

const CITED_THROUGH: Record<string, string> = {
  document: "filed with this asset",
  display_photo: "display photo",
  service_record: "service record",
  policy: "insurance policy",
};

export function HoldingLink({ item }: { item: DocumentCitation }) {
  return <Link to={holdingHref(item)}>{item.name}</Link>;
}

/** Only what is worth a glance: that a file is restricted, signed, or changed since. Unsigned is the ordinary case. */
export function FilePills({ doc }: { doc: LiveDocument }) {
  const audience = audienceLabel(doc);
  const signed = signatureBadge(doc);
  if (!audience && signed.tone === "muted") return null;
  return (
    <div className="vault-pills">
      {audience ? <span className="badge">{audience}</span> : null}
      {signed.tone !== "muted" ? <span className={signed.tone === "ok" ? "badge badge-ok" : "badge badge-warn"}>{signed.label}</span> : null}
    </div>
  );
}

function folderWords(path = ""): string {
  return path.split("/").filter(Boolean).join(" / ") || "Unfiled";
}

/** What the insurance policies kept on this paper say. The office's policies are read once, and only when a file carries one. */
function usePolicyFacts(doc: LiveDocument): [string, string][] {
  const carriesOne = Boolean(doc.cited_by?.some((item) => item.via.includes("policy")));
  const load = useFolioLoad(carriesOne, `${doc.office_id}:policies`, () =>
    everyPage((offset) => listPolicies(doc.office_id, { include_expired: true, limit: 100, offset })));
  if (!carriesOne) return [];
  if (load.failed) return [["Insurer", "Could not be read"]];
  return (load.data ?? [])
    .filter((row) => row.document_id === doc.id)
    .flatMap((row) => [["Insurer", row.carrier], ...policyFacts(row)] as [string, string][]);
}

/** Asks before a stored file is written over, since the earlier one is not kept. */
export function ReplaceDialog({ doc, file, onReplaced, onClose }: {
  doc: LiveDocument;
  file: File;
  onReplaced: (doc: LiveDocument) => void;
  onClose: () => void;
}) {
  const [expires, setExpires] = useState(doc.expires_at || "");
  return (
    <ConfirmDialog
      title="Replace this file?"
      confirmLabel="Replace file"
      onClose={onClose}
      onConfirm={async () => {
        const saved = await replaceVaultFile(doc, file, expires).catch((err) => {
          throw new Error(folioFailureMessage(err, "The file could not be replaced."));
        });
        onReplaced(saved);
      }}
    >
      <p>“{file.name}” will take the place of “{doc.title}”. Its title, folder and links stay. The earlier file is not kept.</p>
      {doc.signature_status && !doc.signature_status.unsigned ? <p>Signatures on the earlier file do not carry over to the new one.</p> : null}
      {doc.expires_at ? (
        <label className="vault-field">
          Expires
          <input className="field" type="date" value={expires} onChange={(event) => setExpires(event.target.value)} />
        </label>
      ) : null}
    </ConfirmDialog>
  );
}

/** A file picker behind an ordinary button. */
function usePicker(onFile: (file: File) => void) {
  const input = useRef<HTMLInputElement>(null);
  return {
    pick: () => input.current?.click(),
    field: (
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Replacement file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    ),
  };
}

interface FileProps {
  doc: LiveDocument;
  canWrite: boolean;
  /** Files dropped on this one, or picked to take its place. */
  onReplace: (doc: LiveDocument, files: File[]) => void;
}

/** One file as a page to swipe through: its first page at the left, and what it is at the right. */
export function FileSpread({ doc, canWrite, onReplace, onRename, onManage }: FileProps & {
  onRename: (title: string) => Promise<void>;
  onManage: () => void;
}) {
  const { open, problem, viewer } = useOpenFile();
  const canReplace = canWrite && !isLinkOnly(doc);
  const { over, dropProps } = useFileDrop(canReplace, (files) => onReplace(doc, files));
  const { pick, field } = usePicker((file) => onReplace(doc, [file]));
  const policy = usePolicyFacts(doc);
  return (
    <article className="spread is-file" aria-label={doc.title}>
      <div className={over ? "file-plate is-over" : "file-plate"} {...dropProps}>
        <button type="button" className="file-open" aria-label={`Open ${doc.title}`} onClick={() => void open(doc)}>
          <FirstPage doc={doc} />
        </button>
        {over ? <span className="drop-word">Drop to replace this file</span> : null}
      </div>
      <div className="file-words">
        <p className="kicker">{doc.category}</p>
        <SpreadName noun="file" name={doc.title} canEdit={canWrite} onRename={onRename} />
        <hr />
        <dl>
          {doc.cited_by?.length ? (
            <div>
              <dt>Concerns</dt>
              <dd>
                <ul aria-label="Assets that cite this file">
                  {doc.cited_by.map((item) => <li key={item.ref}><HoldingLink item={item} /></li>)}
                </ul>
              </dd>
            </div>
          ) : null}
          {doc.expires_at ? <div><dt>Expires</dt><dd>{parseIsoDate(doc.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</dd></div> : null}
          {policy.map(([label, value], index) => <div key={`${label}-${index}`}><dt>{label}</dt><dd>{value}</dd></div>)}
          <div><dt>Filed in</dt><dd>{folderWords(doc.folder_path)}</dd></div>
        </dl>
        <FilePills doc={doc} />
        <div className="file-acts">
          <ActionButton action="view" accent onClick={() => void open(doc)}>Open</ActionButton>
          {canReplace ? <ActionButton action="replace" onClick={pick}>Replace</ActionButton> : null}
          {canWrite ? <ActionButton action="manage" onClick={onManage}>Manage</ActionButton> : null}
        </div>
        {field}
        {problem ? <p role="alert">{problem}</p> : null}
      </div>
      {viewer}
    </article>
  );
}

/** One file in full for the steward: its first page, everything recorded about it, and what can be done to it. */
export function FileDetails({ doc, canWrite, audience, onReplace, onSaved, onMove, onDelete }: FileProps & {
  audience: AudiencePerson[];
  onSaved: (doc: LiveDocument) => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const { open, problem, viewer } = useOpenFile();
  const [visibility, setVisibility] = useState<"office" | "selected">("office");
  const [allowed, setAllowed] = useState<string[]>([]);
  const [fault, setFault] = useState("");
  const canReplace = canWrite && !isLinkOnly(doc);
  const { over, dropProps } = useFileDrop(canReplace, (files) => onReplace(doc, files));
  const { pick, field } = usePicker((file) => onReplace(doc, [file]));
  const policy = usePolicyFacts(doc);
  const savedVisibility = doc.visibility === "selected" ? "selected" : "office";
  const savedAllowed = (doc.allowed_npubs ?? []).join(",");
  useEffect(() => {
    setVisibility(savedVisibility);
    setAllowed(savedAllowed ? savedAllowed.split(",") : []);
  }, [doc.id, savedVisibility, savedAllowed]);
  const accessChanged = visibility !== savedVisibility || (visibility === "selected" && allowed.join(",") !== savedAllowed);

  // The list says whether a file is signed. Who signed it is on the full record.
  const signers = useFolioLoad(
    Boolean(doc.ref && !doc.signatures && doc.signature_status && !doc.signature_status.unsigned),
    `signers:${doc.id}:${doc.sha256 || ""}:${doc.signature_status?.verified_count ?? 0}`,
    async () => (await getByRef(doc.ref!)).row?.signatures ?? [],
  );
  const signatures = doc.signatures ?? signers.data ?? [];

  async function save(change: () => Promise<{ document: LiveDocument }>, failed: string) {
    setFault("");
    try {
      onSaved((await change()).document);
    } catch (err) {
      setFault(folioFailureMessage(err, failed));
    }
  }

  return (
    <div className="vault-detail">
      <div className={over ? "file-plate is-over" : "file-plate"} {...dropProps}>
        <button type="button" className="file-open" aria-label={`Open ${doc.title}`} onClick={() => void open(doc)}>
          <FirstPage doc={doc} />
        </button>
        {over ? <span className="drop-word">Drop to replace this file</span> : null}
      </div>
      <CardActions>
        <ActionButton action="view" label="Open" onClick={() => void open(doc)} />
        {canReplace ? <ActionButton action="replace" label="Replace" onClick={pick} /> : null}
        {doc.sha256 ? (
          <ActionButton
            action="sign"
            label="Sign document"
            onClick={() => void save(
              async () => saveDocument({ office_id: doc.office_id, doc_id: doc.id, signature_event: await signDocumentAttestation(doc) }),
              "The document could not be signed.",
            )}
          />
        ) : null}
        {canWrite ? (
          <>
            <ActionButton action="move" label="Move" onClick={onMove} />
            <ActionButton action="delete" label="Delete" onClick={onDelete} />
          </>
        ) : null}
      </CardActions>
      {field}
      {problem || fault ? <p role="alert">{problem || fault}</p> : null}
      <FilePills doc={doc} />
      <dl className="vault-facts">
        <div><dt>Folder</dt><dd>{folderWords(doc.folder_path)}</dd></div>
        <div><dt>Category</dt><dd>{doc.category}</dd></div>
        {doc.expires_at ? <div><dt>Expires</dt><dd className="num">{doc.expires_at}</dd></div> : null}
        {policy.map(([label, value], index) => <div key={`${label}-${index}`}><dt>{label}</dt><dd>{value}</dd></div>)}
        {doc.cited_by?.length ? (
          <div>
            <dt>Assets</dt>
            <dd>
              <ul className="vault-cites" aria-label="Assets that cite this file">
                {doc.cited_by.map((item) => (
                  <li key={item.ref}>
                    <HoldingLink item={item} />
                    <span className="muted"> · {item.via.map((via) => CITED_THROUGH[via] ?? via).join(", ")}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
        {doc.sha256 ? <div><dt>Fingerprint</dt><dd className="num">{doc.sha256.slice(0, 12)}</dd></div> : null}
        {signatures.length ? (
          <div>
            <dt>Signed by</dt>
            <dd>
              <ul className="vault-cites">
                {signatures.map((item) => (
                  <li key={`${item.signer_npub}:${item.sha256}:${item.id || ""}`}>
                    {truncateNpub(item.signer_npub)}
                    <span className="muted">
                      {item.signed_at ? ` · ${item.signed_at}` : ""}
                      {item.stale ? " · File changed since signed" : item.valid ? " · Verified" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
      {canWrite ? (
        <>
          <VisibilityPicker visibility={visibility} allowed={allowed} people={audience} onVisibility={setVisibility} onAllowed={setAllowed} />
          {accessChanged ? (
            <CardActions>
              <ActionButton
                action="save"
                accent
                onClick={() => void save(
                  () => saveDocument({
                    office_id: doc.office_id,
                    doc_id: doc.id,
                    title: doc.title,
                    filename: doc.filename,
                    category: doc.category,
                    visibility,
                    allowed_npubs: visibility === "selected" ? allowed : [],
                  }),
                  "Access could not be saved.",
                )}
              >
                Save access
              </ActionButton>
            </CardActions>
          ) : null}
        </>
      ) : null}
      {viewer}
    </div>
  );
}
