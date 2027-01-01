import { useEffect, useMemo, useRef, useState } from "react";
import { checkPayment, formatSats, getStoredNpub, payLink } from "@tollbooth-dpyc/web";
import { InvoiceQr, useBalance } from "@tollbooth-dpyc/web/react";
import { retryUnfunded } from "../lib/useFolioLoad.ts";
import {
  authoritativePendingIds,
  dismissInvoice,
  forgetInvoice,
  paymentFromMcpBody,
  paymentIsDone,
  pruneStoredInvoices,
  purchaseFromMcpBody,
  readDismissed,
  readStoredInvoices,
  rememberInvoice,
  requestLooksLikeCheckPayment,
  requestLooksLikePurchase,
  type StoredInvoice,
} from "../lib/pendingInvoice.ts";
import { ActionButton } from "./ActionButton.tsx";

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
  const [fresh, setFresh] = useState<string[]>([]);
  const [settled, setSettled] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [nativeOpen, setNativeOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const pendingRef = useRef<StoredInvoice[]>([]);
  const freshRef = useRef<Map<string, number>>(new Map());
  const balGen = useRef(0);

  useEffect(() => {
    setStored(readStoredInvoices(npub));
    setDismissed(readDismissed(npub));
    setFresh([]);
    setSettled([]);
    freshRef.current = new Map();
  }, [npub]);

  function dropFresh(id: string) {
    if (!freshRef.current.has(id)) return;
    freshRef.current.delete(id);
    setFresh([...freshRef.current.keys()]);
  }

  function forgetPaid(id: string) {
    dropFresh(id);
    setSettled((current) => (current.includes(id) ? current : [...current, id]));
    setStored(forgetInvoice(npub, id));
    setOpenId((current) => (current === id ? null : current));
  }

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
              freshRef.current.set(invoice.id, balGen.current);
              setFresh([...freshRef.current.keys()]);
              setStored(rememberInvoice(npub, invoice));
              void refresh();
            }
          })
          .catch(() => undefined);
      }
      if (requestLooksLikeCheckPayment(body)) {
        void response
          .clone()
          .text()
          .then((text) => {
            const payment = paymentFromMcpBody(text, body);
            if (payment && paymentIsDone(payment.status) && npub) {
              forgetPaid(payment.id);
              void refresh();
              void retryUnfunded();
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

  useEffect(() => {
    if (!bal || !npub) return;
    balGen.current += 1;
    const liveIds = authoritativePendingIds(bal);
    if (liveIds) {
      setSettled((current) => current.filter((id) => liveIds.includes(id)));
      const keep = new Set([...liveIds, ...freshRef.current.keys()]);
      for (const [id, rememberedAt] of [...freshRef.current.entries()]) {
        if (liveIds.includes(id)) {
          freshRef.current.delete(id);
          keep.delete(id);
          keep.add(id);
        } else if (balGen.current > rememberedAt) {
          freshRef.current.delete(id);
          keep.delete(id);
        }
      }
      setFresh([...freshRef.current.keys()]);
      setStored(pruneStoredInvoices(npub, keep));
      return;
    }
    let cancelled = false;
    void Promise.all(
      readStoredInvoices(npub).map(async (row) => {
        try {
          const answer = await checkPayment(row.id);
          if (paymentIsDone(answer.status)) return row.id;
        } catch {
          /* keep the stored invoice until the server can say */
        }
        return null;
      }),
    ).then((gone) => {
      if (cancelled) return;
      const drop = gone.filter((id): id is string => Boolean(id));
      if (drop.length === 0) return;
      let next = readStoredInvoices(npub);
      for (const id of drop) {
        dropFresh(id);
        next = forgetInvoice(npub, id);
      }
      setStored(next);
    });
    return () => {
      cancelled = true;
    };
  }, [bal, npub]);

  const pendingIds = authoritativePendingIds(bal);
  const pending = useMemo(() => {
    const visible = stored.filter((row) => !dismissed.includes(row.id) && !settled.includes(row.id));
    if (!bal) return visible.filter((row) => fresh.includes(row.id));
    if (pendingIds) {
      const known = visible.filter((row) => pendingIds.includes(row.id) || fresh.includes(row.id));
      const extras = pendingIds
        .filter((id) => !dismissed.includes(id) && !settled.includes(id) && !known.some((row) => row.id === id))
        .map((id) => ({ id, bolt11: null, checkoutLink: null, sats: 0 }));
      return [...known, ...extras];
    }
    return visible;
  }, [bal, dismissed, fresh, pendingIds, settled, stored]);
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
        if (paymentIsDone(answer.status)) {
          forgetPaid(open.id);
          await refresh();
          void retryUnfunded();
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
    dropFresh(id);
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
              <ActionButton action="view" label="View" onClick={() => setOpenId(invoice.id)} />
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
