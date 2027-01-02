import { useState } from "react";
import { useT } from "@tollbooth-dpyc/web/react";
import { FOLIO_NS } from "../i18n/register.ts";

/** A line to paste somewhere else, with the button that copies it. `label` says what the button does. */
export function CopyLine({ text, label }: { text: string; label: string }) {
  const t = useT(FOLIO_NS);
  const [tried, setTried] = useState({ text: "", copied: false });
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setTried({ text, copied: true });
    } catch {
      setTried({ text, copied: false });
    }
  }
  const now = tried.text === text;
  return (
    <div className="copy-line">
      <span>{text}</span>
      <button type="button" className="chip" aria-label={label} onClick={() => void copy()}>
        {t(now && tried.copied ? "action.copied" : "action.copy")}
      </button>
      <span className="sr-only" role="status">{now ? t(tried.copied ? "action.copied" : "harness.copy.failed") : ""}</span>
    </div>
  );
}
