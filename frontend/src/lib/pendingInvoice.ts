/** Remember a top-up invoice so it can be reopened after the shared Wallet drops it. */

export interface StoredInvoice {
  id: string;
  bolt11: string | null;
  checkoutLink: string | null;
  sats: number;
}

const PREFIX = "foliosteward:invoice:";
const DISMISS_PREFIX = "foliosteward:invoice-dismissed:";
const DISMISS_FALLBACK = "foliosteward:invoice-dismissed";

export function invoiceStorageKey(npub: string): string {
  return `${PREFIX}${npub}`;
}

export function readStoredInvoices(npub: string): StoredInvoice[] {
  if (!npub) return [];
  try {
    const raw = localStorage.getItem(invoiceStorageKey(npub));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredInvoice[];
    return Array.isArray(parsed) ? parsed.filter((row) => row && typeof row.id === "string") : [];
  } catch {
    return [];
  }
}

export function writeStoredInvoices(npub: string, rows: StoredInvoice[]): void {
  if (!npub) return;
  localStorage.setItem(invoiceStorageKey(npub), JSON.stringify(rows));
}

export function rememberInvoice(npub: string, invoice: StoredInvoice): StoredInvoice[] {
  const next = [invoice, ...readStoredInvoices(npub).filter((row) => row.id !== invoice.id)].slice(0, 8);
  writeStoredInvoices(npub, next);
  return next;
}

export function forgetInvoice(npub: string, id: string): StoredInvoice[] {
  const next = readStoredInvoices(npub).filter((row) => row.id !== id);
  writeStoredInvoices(npub, next);
  return next;
}

function parseIds(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? "[]") as string[];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function readDismissed(npub: string): string[] {
  try {
    const scoped = npub ? parseIds(localStorage.getItem(`${DISMISS_PREFIX}${npub}`)) : [];
    const fallback = parseIds(localStorage.getItem(DISMISS_FALLBACK));
    return [...new Set([...scoped, ...fallback])];
  } catch {
    return [];
  }
}

export function dismissInvoice(npub: string, id: string): string[] {
  const next = [...new Set([...readDismissed(npub), id])];
  try {
    localStorage.setItem(DISMISS_FALLBACK, JSON.stringify(next));
    if (npub) localStorage.setItem(`${DISMISS_PREFIX}${npub}`, JSON.stringify(next));
  } catch {
    /* a visitor who blocks site data still hides the invoice for this visit */
  }
  if (npub) forgetInvoice(npub, id);
  return next;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

export function invoiceFromPurchase(payload: unknown): StoredInvoice | null {
  const row = asRecord(payload);
  if (!row) return null;
  const id = typeof row.invoice_id === "string" ? row.invoice_id : "";
  if (!id) return null;
  const bolt11 =
    (typeof row.lightning_invoice === "string" && row.lightning_invoice) ||
    (typeof row.payment_request === "string" && row.payment_request) ||
    null;
  const checkoutLink = typeof row.checkout_link === "string" ? row.checkout_link : null;
  const sats = typeof row.amount_sats === "number" ? row.amount_sats : 0;
  return { id, bolt11, checkoutLink, sats };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Pull a purchase_credits answer out of a JSON or SSE MCP body. */
export function purchaseFromMcpBody(body: string): StoredInvoice | null {
  const chunks = body.includes("data:")
    ? body
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
    : [body];
  for (const chunk of chunks) {
    const message = asRecord(parseJson(chunk));
    const result = asRecord(message?.result);
    const content = Array.isArray(result?.content) ? result.content : [];
    for (const block of content) {
      const text = asRecord(block)?.text;
      if (typeof text !== "string") continue;
      const invoice = invoiceFromPurchase(parseJson(text));
      if (invoice) return invoice;
    }
    const direct = invoiceFromPurchase(result) ?? invoiceFromPurchase(message);
    if (direct) return direct;
  }
  return null;
}

export function requestLooksLikePurchase(body: string | null | undefined): boolean {
  return Boolean(body && /purchase_credits/.test(body));
}
