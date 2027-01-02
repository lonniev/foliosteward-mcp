import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  Archive,
  Ban,
  Check,
  ClipboardPlus,
  Copy,
  Download,
  Eye,
  FileUp,
  FolderInput,
  Info,
  Link2,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Signature,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

/** One glyph per common action, so the same act looks the same on every page. */
const ICONS = {
  add: Plus,
  archive: Archive,
  assign: ClipboardPlus,
  close: X,
  copy: Copy,
  delete: Trash2,
  details: Info,
  done: Check,
  download: Download,
  edit: Pencil,
  expand: Maximize2,
  manage: SlidersHorizontal,
  move: FolderInput,
  restore: Minimize2,
  relate: Link2,
  replace: FileUp,
  refresh: RefreshCw,
  save: Save,
  send: Send,
  sign: Signature,
  undo: Undo2,
  view: Eye,
  withdraw: Ban,
} as const;

export type FolioAction = keyof typeof ICONS;

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "title"> & {
  action: FolioAction;
  accent?: boolean;
} & (
    | { label: string; children?: never }
    | { label?: never; children: ReactNode }
  );

/**
 * A button for a common action. Give it `label` for the icon alone, with the
 * label as its tooltip and spoken name, or children for the icon beside words.
 */
export function ActionButton({ action, accent = false, label, children, type = "button", ...rest }: Props) {
  const Icon = ICONS[action];
  const className = ["chip", accent && "chip-accent", label && "chip-icon"].filter(Boolean).join(" ");
  return (
    <button type={type} className={className} title={label ? (rest["aria-label"] ?? label) : undefined} aria-label={label} {...rest}>
      <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
      {children}
    </button>
  );
}
