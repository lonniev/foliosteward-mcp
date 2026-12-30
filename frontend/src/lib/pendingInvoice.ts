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

function dedupeInvoices(rows: StoredInvoice[]): StoredInvoice[] {
  const seen = new Set<string>();
  const next: StoredInvoice[] = [];
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || seen.has(row.id)) continue;
    seen.add(row.id);
    next.push(row);
  }
  return next;
}

export function readStoredInvoices(npub: string): StoredInvoice[] {
  if (!npub) return [];
  try {
    const raw = localStorage.getItem(invoiceStorageKey(npub));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredInvoice[];
    return Array.isArray(parsed) ? dedupeInvoices(parsed) : [];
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

/** Drop stored invoices the server no longer lists as pending. */
export function pruneStoredInvoices(npub: string, keepIds: Iterable<string>): StoredInvoice[] {
  const keep = new Set(keepIds);
  const next = readStoredInvoices(npub).filter((row) => keep.has(row.id));
  writeStoredInvoices(npub, next);
  return next;
}

export interface PendingBalance {
  pending_invoices?: number;
  pending_invoice_ids?: string[];
}

/**
 * Server pending ids when the balance is authoritative.
 * `null` means the balance has not loaded, or an older response only gave a count.
 * An empty array means the server reports nothing pending.
 */
export function authoritativePendingIds(bal: PendingBalance | null | undefined): string[] | null {
  if (!bal) return null;
  if (Array.isArray(bal.pending_invoice_ids)) {
    return bal.pending_invoice_ids.filter((id) => typeof id === "string");
  }
  if ((bal.pending_invoices ?? 0) === 0) return [];
  return null;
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
  for (const payload of toolPayloads(body)) {
    const invoice = invoiceFromPurchase(payload);
    if (invoice) return invoice;
  }
  return null;
}

export function requestLooksLikePurchase(body: string | null | undefined): boolean {
  return Boolean(body && /purchase_credits/.test(body));
}

export function requestLooksLikeCheckPayment(body: string | null | undefined): boolean {
  return Boolean(body && /check_payment/.test(body));
}

function mcpChunks(body: string): unknown[] {
  const chunks = body.includes("data:")
    ? body
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
    : [body];
  return chunks.map(parseJson);
}

function toolPayloads(body: string): unknown[] {
  const payloads: unknown[] = [];
  for (const chunk of mcpChunks(body)) {
    const message = asRecord(chunk);
    const result = asRecord(message?.result);
    const content = Array.isArray(result?.content) ? result.content : [];
    for (const block of content) {
      const text = asRecord(block)?.text;
      if (typeof text === "string") payloads.push(parseJson(text) ?? text);
    }
    if (result) payloads.push(result);
    if (message) payloads.push(message);
  }
  return payloads;
}

export function invoiceIdFromCheckPaymentRequest(body: string | null | undefined): string | null {
  if (!body) return null;
  for (const chunk of mcpChunks(body)) {
    const message = asRecord(chunk);
    const params = asRecord(message?.params);
    const args = asRecord(params?.arguments) ?? asRecord(message?.arguments);
    const id = args?.invoice_id;
    if (typeof id === "string" && id) return id;
  }
  const match = body.match(/"invoice_id"\s*:\s*"([^"]+)"/);
  return match?.[1] ?? null;
}

export interface PaymentCheck {
  id: string;
  status: string;
}

export function paymentFromMcpBody(body: string, requestBody?: string | null): PaymentCheck | null {
  const requestId = invoiceIdFromCheckPaymentRequest(requestBody);
  for (const payload of toolPayloads(body)) {
    const row = asRecord(payload);
    if (!row) continue;
    const status = typeof row.status === "string" ? row.status : "";
    if (!status) continue;
    const id = (typeof row.invoice_id === "string" && row.invoice_id) || requestId || "";
    if (!id) continue;
    return { id, status };
  }
  return null;
}

export function paymentIsDone(status: string | null | undefined): boolean {
  return /^(settled|paid|expired|invalid)$/i.test(status ?? "");
}
