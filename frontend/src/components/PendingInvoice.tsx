import { useEffect, useMemo, useRef, useState } from "react";
import { checkPayment, formatSats, getStoredNpub, payLink } from "@tollbooth-dpyc/web";
import { InvoiceQr, useBalance } from "@tollbooth-dpyc/web/react";
import {
  dismissInvoice,
  forgetInvoice,
  purchaseFromMcpBody,
  readDismissed,
  readStoredInvoices,
  rememberInvoice,
  requestLooksLikePurchase,
  type StoredInvoice,
} from "../lib/pendingInvoice.ts";

function walletInvoiceOpen(): boolean {
  return Boolean(document.querySelector(".tb-wallet-invoice"));
}

function pendingNoteLabel(count: number): string {
  return count === 1 ? "1 invoice awaiting payment" : `${count} invoices awaiting payment`;
}

function rewritePendingNote(note: Element, count: number) {
  const label = pendingNoteLabel(count);
  const walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (/awaiting payment/i.test(node.textContent ?? "")) {
      if (node.textContent !== label) node.textContent = label;
      return;
    }
    node = walker.nextNode();
  }
}

function invoiceLabel(invoice: StoredInvoice): string {
  if (invoice.sats) return `${formatSats(invoice.sats)} sats awaiting payment.`;
  return `Invoice ${invoice.id} awaiting payment.`;
}

async function requestBody(input: RequestInfo | URL, init?: RequestInit): Promise<string> {
  if (typeof init?.body === "string") return init.body;
  if (input instanceof Request) {
    try {
      return await input.clone().text();
    } catch {
      return "";
    }
  }
  return "";
}

export function PendingInvoice() {
  const { bal, refresh } = useBalance({ fresh: true });
  const npub = getStoredNpub() ?? "";
  const [stored, setStored] = useState<StoredInvoice[]>(() => readStoredInvoices(npub));
  const [dismissed, setDismissed] = useState<string[]>(() => readDismissed(npub));
  const [openId, setOpenId] = useState<string | null>(null);
  const [nativeOpen, setNativeOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const pendingRef = useRef<StoredInvoice[]>([]);

  useEffect(() => {
    setStored(readStoredInvoices(npub));
    setDismissed(readDismissed(npub));
  }, [npub]);

  useEffect(() => {
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const body = await requestBody(input, init);
      const response = await orig(input, init);
      if (requestLooksLikePurchase(body)) {
        void response
          .clone()
          .text()
          .then((text) => {
            const invoice = purchaseFromMcpBody(text);
            if (invoice && npub) {
              setStored(rememberInvoice(npub, invoice));
              void refresh();
            }
          })
          .catch(() => undefined);
      }
      return response;
    };
    return () => {
      window.fetch = orig;
    };
  }, [npub, refresh]);

  const pendingIds = bal?.pending_invoice_ids ?? [];
  const pending = useMemo(() => {
    const known = stored.filter(
      (row) => !dismissed.includes(row.id) && (pendingIds.length === 0 || pendingIds.includes(row.id)),
    );
    const extras = pendingIds
      .filter((id) => !dismissed.includes(id) && !known.some((row) => row.id === id))
      .map((id) => ({ id, bolt11: null, checkoutLink: null, sats: 0 }));
    if ((bal?.pending_invoices ?? 0) > 0 && known.length === 0 && extras.length === 0) {
      return stored.filter((row) => !dismissed.includes(row.id));
    }
    return [...known, ...extras];
  }, [bal?.pending_invoices, dismissed, pendingIds, stored]);
  pendingRef.current = pending;

  useEffect(() => {
    const openFirst = () => {
      const first = pendingRef.current[0];
      if (first) setOpenId(first.id);
    };
    const sync = () => {
      setNativeOpen(walletInvoiceOpen());
      const live = pendingRef.current.length > 0;
      document.querySelectorAll(".tb-wallet-balance .tb-wallet-note").forEach((note) => {
        const pendingNote = /awaiting payment/i.test(note.textContent ?? "");
        if (!pendingNote) {
          note.removeAttribute("data-pending-invoice");
          note.removeAttribute("hidden");
          note.removeAttribute("role");
          note.removeAttribute("tabindex");
          return;
        }
        if (!live) {
          note.setAttribute("hidden", "");
          note.removeAttribute("data-pending-invoice");
          return;
        }
        note.removeAttribute("hidden");
        note.setAttribute("data-pending-invoice", "true");
        rewritePendingNote(note, pendingRef.current.length);
        note.setAttribute("role", "button");
        note.setAttribute("tabindex", "0");
        (note as HTMLElement).onclick = openFirst;
        (note as HTMLElement).onkeydown = (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openFirst();
          }
        };
      });
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pending.length]);

  useEffect(() => {
    const live = pending.length > 0;
    document.querySelectorAll(".tb-wallet-balance .tb-wallet-note").forEach((note) => {
      if (!/awaiting payment/i.test(note.textContent ?? "")) return;
      if (live) {
        note.removeAttribute("hidden");
        rewritePendingNote(note, pending.length);
      } else note.setAttribute("hidden", "");
    });
  }, [pending.length]);

  const open = pending.find((row) => row.id === openId) ?? null;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function tick() {
      if (!open) return;
      setChecking(true);
      try {
        const answer = await checkPayment(open.id);
        if (cancelled) return;
        setStatus(answer.status ?? null);
        if (answer.status === "Settled") {
          setStored(forgetInvoice(npub, open.id));
          setOpenId(null);
          await refresh();
        }
        if (answer.status === "Expired" || answer.status === "Invalid") {
          setStored(forgetInvoice(npub, open.id));
          setOpenId(null);
          await refresh();
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    void tick();
    const timer = window.setInterval(() => void tick(), 7000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, npub, refresh]);

  if (nativeOpen || pending.length === 0) return null;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the invoice stays on screen */
    }
  }

  function dismiss(id: string) {
    setDismissed(dismissInvoice(npub, id));
    setStored(readStoredInvoices(npub));
    if (openId === id) setOpenId(null);
  }

  return (
    <section className="card pending-invoice" aria-label="Pending invoice">
      <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
        Pending invoice
      </h2>
      {pending
        .filter((invoice) => invoice.id !== openId)
        .map((invoice) => (
          <div key={invoice.id} className="pending-invoice-row">
            <button type="button" className="pending-invoice-open" onClick={() => setOpenId(invoice.id)}>
              {invoiceLabel(invoice)}
            </button>
            <div className="pending-invoice-actions">
              <button type="button" className="chip chip-accent" onClick={() => setOpenId(invoice.id)}>
                Pay
              </button>
              <button type="button" className="chip" onClick={() => setOpenId(invoice.id)}>
                View
              </button>
              <button type="button" className="chip" onClick={() => dismiss(invoice.id)}>
                Dismiss
              </button>
            </div>
          </div>
        ))}
      {open ? (
        <div className="pending-invoice-pay">
          {open.sats ? <p>Invoice for {formatSats(open.sats)} sats</p> : <p>Invoice {open.id}</p>}
          {open.bolt11 ? <InvoiceQr bolt11={open.bolt11} className="tb-wallet-qr" /> : <p className="muted">This browser does not have the QR for that invoice. Check payment, or make a new invoice.</p>}
          <div className="pending-invoice-actions">
            {open.bolt11 || open.checkoutLink ? (
              <a className="chip chip-accent" href={payLink({ id: open.id, bolt11: open.bolt11, checkoutLink: open.checkoutLink, sats: open.sats }) ?? "#"}>
                Open in wallet
              </a>
            ) : null}
            {open.bolt11 ? (
              <button type="button" className="chip" onClick={() => void copy(open.bolt11!)}>
                {copied ? "Copied" : "Copy invoice"}
              </button>
            ) : null}
            {open.checkoutLink ? (
              <a className="chip" href={open.checkoutLink} target="_blank" rel="noreferrer">
                Open checkout
              </a>
            ) : null}
            <button type="button" className="chip" disabled={checking} onClick={() => setOpenId(open.id)}>
              {checking ? "Checking…" : "Check now"}
            </button>
            <button type="button" className="chip" onClick={() => setOpenId(null)}>
              Cancel
            </button>
            <button type="button" className="chip" onClick={() => dismiss(open.id)}>
              Dismiss
            </button>
          </div>
          <p className="muted" aria-live="polite">
            {status ? `Payment status: ${status}. Watching for your payment.` : "Watching for your payment."}
          </p>
        </div>
      ) : null}
    </section>
  );
}
