import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, Link2 } from "lucide-react";
import { FolioDialog } from "./FolioDialog.tsx";
import { folioFailureMessage, type LiveDocument } from "../lib/mcp.ts";
import { firstPagePicture } from "../lib/pdfPage.ts";
import { isLinkOnly, isPreviewable } from "../lib/vault.ts";
import { fileKey, readForViewing } from "../lib/vaultFile.ts";

/** Long enough that swiping past a file does not pay to read it. */
const SETTLE_MS = 300;

/** A picture of the file's first page, or a plain sheet naming its kind when there is none to show. */
export function FirstPage({ doc }: { doc: LiveDocument }) {
  const [src, setSrc] = useState("");
  const [state, setState] = useState<"reading" | "shown" | "none">("reading");
  const key = fileKey(doc);
  const canShow = isPreviewable(doc) && !isLinkOnly(doc);

  useEffect(() => {
    setSrc("");
    setState(canShow ? "reading" : "none");
    if (!canShow) return;
    let gone = false;
    let url = "";
    const timer = window.setTimeout(() => {
      readForViewing(doc)
        .then(({ blob, image }) => (image ? blob : firstPagePicture(blob)))
        .then((picture) => {
          if (gone) return;
          url = URL.createObjectURL(picture);
          setSrc(url);
          setState("shown");
        })
        .catch(() => { if (!gone) setState("none"); });
    }, SETTLE_MS);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, canShow]);

  if (src) return <img className="first-page" src={src} alt={`First page of ${doc.title}`} onError={() => { setSrc(""); setState("none"); }} />;
  const Glyph = isLinkOnly(doc) ? Link2 : FileText;
  return (
    <div className={state === "reading" ? "first-page is-sheet is-reading" : "first-page is-sheet"} role={state === "reading" ? "status" : undefined}>
      {state === "reading" ? <span className="sr-only">Reading the first page…</span> : (
        <>
          <Glyph aria-hidden size={34} strokeWidth={1} />
          <span>{isLinkOnly(doc) ? "Kept at a link" : (doc.filename || "").split(".").pop()?.toUpperCase() || "File"}</span>
        </>
      )}
    </div>
  );
}

/** What pressing Open does: the file over the page, a new tab for a link, or a download for anything else. */
export function useOpenFile() {
  const [viewing, setViewing] = useState<{ title: string; url: string; image: boolean } | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => () => { if (viewing) URL.revokeObjectURL(viewing.url); }, [viewing]);

  async function open(doc: LiveDocument) {
    setProblem("");
    if (isLinkOnly(doc)) {
      if (/^https?:\/\//i.test(doc.file_url || "")) window.open(doc.file_url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const { blob, image } = await readForViewing(doc);
      if (isPreviewable(doc)) {
        setViewing({ title: doc.title, url: URL.createObjectURL(blob), image });
        return;
      }
      const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: doc.filename || doc.title });
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setProblem(folioFailureMessage(err, "The file could not be opened."));
    }
  }

  const viewer = viewing ? createPortal(
    <FolioDialog title={viewing.title} wide onClose={() => setViewing(null)} storageKey="foliosteward:dialog-rect:vault-file">
      <div className="vault-preview">
        {viewing.image ? <img src={viewing.url} alt={viewing.title} /> : <iframe title={viewing.title} src={viewing.url} />}
      </div>
    </FolioDialog>,
    document.body,
  ) : null;
  return { open, problem, viewer };
}
