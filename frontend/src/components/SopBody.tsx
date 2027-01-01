import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { safePicture } from "@tollbooth-dpyc/web/markdown";
import { FolioDialog } from "./FolioDialog.tsx";
import { folioPageHref, readFolioAddress, remarkDates, sopUrl, type FolioAddress } from "../lib/folioLinks.ts";
import { folioFailureMessage, getByRef } from "../lib/mcp.ts";
import { holdingHref } from "../lib/openHolding.ts";
import { downloadVaultFile, isPreviewable } from "../lib/vault.ts";

const PEOPLE = new Set(["person", "vendor", "staff"]);

type Opened =
  | { kind: "file"; title: string; url: string; image: boolean }
  | { kind: "person"; name: string; rows: [string, ReactNode][] };

function contactRows(row: Record<string, unknown>): [string, ReactNode][] {
  const fields = (Array.isArray(row.custom_fields) ? row.custom_fields : []) as { key: string; value: string }[];
  const rows: [string, ReactNode][] = [];
  if (row.role) rows.push(["Role", String(row.role)]);
  for (const { key, value } of fields) {
    if (!value) continue;
    const label = key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
    if (/phone|mobile|cell/i.test(key)) rows.push([label, <a href={`tel:${value.replace(/[^\d+]/g, "")}`}>{value}</a>]);
    else if (/e-?mail/i.test(key)) rows.push([label, <a href={`mailto:${value}`}>{value}</a>]);
    else rows.push([label, value]);
  }
  if (row.notes) rows.push(["Notes", String(row.notes)]);
  return rows;
}

/** A picture kept in the Vault, drawn in the writing. */
function VaultPicture({ address, alt }: { address: FolioAddress; alt: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    let made = "";
    void getByRef(address.ref)
      .then(async ({ row }) => {
        if (!row) throw new Error("missing");
        const blob = await downloadVaultFile(row);
        if (!(blob.type || row.mime_type || "").startsWith("image/")) throw new Error("not a picture");
        if (gone) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => { if (!gone) setFailed(true); });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [address.ref]);
  if (url) return <img src={url} alt={alt} />;
  return <span className="muted" data-loading={failed ? undefined : "true"}>{failed ? `${alt || "Picture"} (could not be opened)` : "Loading picture…"}</span>;
}

/**
 * An SOP as people read it: markdown, emoji, web links, and links to people, places, equipment,
 * Vault files and other SOPs. Raw HTML is never drawn, and a link that is none of these is plain text.
 */
export function SopBody({ text, still = false }: { text: string; /** On paper: nothing opens in place. */ still?: boolean }) {
  const navigate = useNavigate();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => () => { if (opened?.kind === "file") URL.revokeObjectURL(opened.url); }, [opened]);

  async function open(address: FolioAddress) {
    setProblem("");
    try {
      const { row } = await getByRef(address.ref);
      if (!row) throw new Error("That record could not be found.");
      if (address.kind === "zone") {
        navigate(holdingHref({ kind: "property", id: String(row.property_id) }));
      } else if (address.kind === "document") {
        if (!isPreviewable(row)) {
          setProblem(`${row.title || row.filename} is in the Vault, in ${row.folder_path || "All files"}. It can't be shown here.`);
          return;
        }
        const blob = await downloadVaultFile(row);
        const image = (blob.type || row.mime_type || "").startsWith("image/");
        // Shown as a picture or a PDF and nothing else, whatever the stored file claims to be.
        const file = image ? blob : new Blob([blob], { type: "application/pdf" });
        setOpened({ kind: "file", title: row.title || row.filename, url: URL.createObjectURL(file), image });
      } else {
        setOpened({ kind: "person", name: String(row.name ?? ""), rows: contactRows(row) });
      }
    } catch (err) {
      setProblem(folioFailureMessage(err, "That record could not be opened."));
    }
  }

  const components = useMemo<Components>(() => ({
    a: ({ href, children }) => {
      const address = readFolioAddress(href);
      if (!address) return href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a> : <span>{children}</span>;
      const page = folioPageHref(address);
      if (page) return <Link to={page}>{children}</Link>;
      if (!still && (address.kind === "document" || address.kind === "zone" || PEOPLE.has(address.kind))) {
        return <button type="button" className="sop-link" onClick={() => void open(address)}>{children}</button>;
      }
      return <span className="sop-named">{children}</span>;
    },
    img: ({ src, alt }) => {
      const address = readFolioAddress(typeof src === "string" ? src : "");
      if (address?.kind === "document") return <VaultPicture address={address} alt={alt ?? ""} />;
      return safePicture(src) ? <img src={src} alt={alt ?? ""} referrerPolicy="no-referrer" /> : <span className="muted">{alt}</span>;
    },
  }), [still]);

  return (
    <>
      <div className="tb-md sop-body">
        <Markdown remarkPlugins={[remarkGfm, remarkBreaks, remarkDates]} skipHtml urlTransform={sopUrl} components={components}>
          {text}
        </Markdown>
      </div>
      {problem ? <p role="alert" className="muted">{problem}</p> : null}
      {opened ? createPortal(
        <FolioDialog title={opened.kind === "file" ? opened.title : opened.name} wide={opened.kind === "file"} onClose={() => setOpened(null)} storageKey={`foliosteward:dialog-rect:sop-${opened.kind}`}>
          {opened.kind === "file" ? (
            <div className="vault-preview">
              {opened.image ? <img src={opened.url} alt={opened.title} /> : <iframe title={opened.title} src={opened.url} />}
            </div>
          ) : (
            <dl className="record-dl">
              {opened.rows.length ? opened.rows.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              )) : <p className="muted">No contact details on file.</p>}
            </dl>
          )}
        </FolioDialog>,
        document.body,
      ) : null}
    </>
  );
}
