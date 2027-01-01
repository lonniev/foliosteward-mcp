import { Check, ChevronDown, Search } from "lucide-react";
import { useId, useRef, useState } from "react";
import { folderTree } from "../lib/folderTree.ts";
import { useLeave } from "../lib/useLeave.ts";

/** Up to this many folders the whole list is in view, and a search field would only be in the way. */
const SEARCH_FROM = 8;

/** One button that opens the list of folders. It takes the same room for ten folders or a thousand. */
export function FolderSelect({ folders, value, onChange }: {
  folders: string[];
  /** A folder's path, or "/" for every file. */
  value: string;
  onChange: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const tree = folderTree(value === "/" ? folders : [...folders, value]);
  const wanted = typed.trim().toLowerCase();
  const shown = [
    ...(wanted ? [] : [{ path: "/", name: "All files", depth: 0 }]),
    ...tree.filter((item) => item.path.toLowerCase().includes(wanted)),
  ];
  const name = value === "/" ? "All files" : value.split("/").pop();

  function close() {
    setOpen(false);
    setTyped("");
  }
  useLeave(box, open, close);

  return (
    <div
      ref={box}
      className="tag-select"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        close();
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={value === "/" ? "field tag-select-trigger" : "field tag-select-trigger is-set"}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Folder: ${name}`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{name}</span>
        <ChevronDown aria-hidden size={16} strokeWidth={1.5} />
      </button>
      <div id={panelId} className="tag-select-panel" role="group" aria-label="Folders" hidden={!open}>
        {tree.length > SEARCH_FROM ? (
          <label className="tag-select-search">
            <Search aria-hidden size={16} strokeWidth={1.5} />
            <input
              type="search"
              aria-label="Find a folder"
              placeholder="Find a folder"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
        ) : null}
        <div className="tag-select-list">
          {shown.map((item) => (
            <button
              key={item.path}
              type="button"
              className="folder-option"
              aria-current={item.path === value || undefined}
              style={{ paddingLeft: `${0.6 + (wanted ? 0 : item.depth * 1.1)}rem` }}
              onClick={() => { onChange(item.path); close(); trigger.current?.focus(); }}
            >
              <span className="tag-select-name">
                {item.name}
                {wanted && item.depth ? <small className="muted">{item.path}</small> : null}
              </span>
              {item.path === value ? <Check aria-hidden size={16} strokeWidth={1.75} /> : null}
            </button>
          ))}
          {shown.length ? null : <p className="muted">No matching folders</p>}
        </div>
      </div>
    </div>
  );
}
