import { useState } from "react";

/** A line to paste somewhere else, with the button that copies it. */
export function CopyLine({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState({ text: "", word: "" });
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid({ text, word: "Copied" });
    } catch {
      setSaid({ text, word: "Select the text to copy it" });
    }
  }
  return (
    <div className="copy-line">
      <span>{text}</span>
      <button type="button" className="chip" aria-label={`Copy ${label}`} onClick={() => void copy()}>
        {said.text === text && said.word === "Copied" ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" role="status">{said.text === text ? said.word : ""}</span>
    </div>
  );
}
