import { beforeEach, describe, expect, it } from "vitest";
import {
  authoritativePendingIds,
  dismissInvoice,
  invoiceFromPurchase,
  invoiceIdFromCheckPaymentRequest,
  paymentFromMcpBody,
  paymentIsDone,
  pruneStoredInvoices,
  purchaseFromMcpBody,
  readDismissed,
  readStoredInvoices,
  rememberInvoice,
  requestLooksLikeCheckPayment,
  requestLooksLikePurchase,
} from "./pendingInvoice.ts";

describe("pending invoices", () => {
  it("reads a purchase_credits answer from a JSON MCP body", () => {
    const body = JSON.stringify({
      jsonrpc: "2.0",
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              success: true,
              invoice_id: "inv-1",
              lightning_invoice: "lnbc1example",
              checkout_link: "https://pay.example/inv-1",
              amount_sats: 500,
            }),
          },
        ],
      },
    });
    expect(purchaseFromMcpBody(body)).toEqual({
      id: "inv-1",
      bolt11: "lnbc1example",
      checkoutLink: "https://pay.example/inv-1",
      sats: 500,
    });
  });

  it("reads the same answer from an SSE MCP body", () => {
    const payload = JSON.stringify({
      jsonrpc: "2.0",
      result: {
        content: [{ type: "text", text: JSON.stringify({ invoice_id: "inv-2", payment_request: "lnbc1sse", amount_sats: 100 }) }],
      },
    });
    expect(purchaseFromMcpBody(`event: message\ndata: ${payload}\n`)).toMatchObject({ id: "inv-2", bolt11: "lnbc1sse" });
  });

  it("ignores a balance answer and spots a purchase request", () => {
    expect(invoiceFromPurchase({ balance_api_sats: 0, pending_invoices: 1 })).toBeNull();
    expect(requestLooksLikePurchase('{"method":"tools/call","params":{"name":"foliosteward_purchase_credits"}}')).toBe(true);
    expect(requestLooksLikePurchase('{"method":"tools/call","params":{"name":"foliosteward_check_balance"}}')).toBe(false);
  });

  it("treats a loaded zero pending count as no live invoices", () => {
    expect(authoritativePendingIds(null)).toBeNull();
    expect(authoritativePendingIds({ pending_invoices: 0 })).toEqual([]);
    expect(authoritativePendingIds({ pending_invoices: 0, pending_invoice_ids: [] })).toEqual([]);
    expect(authoritativePendingIds({ pending_invoice_ids: ["inv-2"] })).toEqual(["inv-2"]);
    expect(authoritativePendingIds({ pending_invoices: 2 })).toBeNull();
  });

  it("reads a settled check_payment answer and the invoice id from the request", () => {
    const request = JSON.stringify({
      method: "tools/call",
      params: { name: "foliosteward_check_payment", arguments: { invoice_id: "inv-1" } },
    });
    const body = JSON.stringify({
      jsonrpc: "2.0",
      result: { content: [{ type: "text", text: JSON.stringify({ status: "Settled", invoice_id: "inv-1" }) }] },
    });
    expect(requestLooksLikeCheckPayment(request)).toBe(true);
    expect(invoiceIdFromCheckPaymentRequest(request)).toBe("inv-1");
    expect(paymentFromMcpBody(body, request)).toEqual({ id: "inv-1", status: "Settled" });
    expect(paymentIsDone("Settled")).toBe(true);
    expect(paymentIsDone("paid")).toBe(true);
    expect(paymentIsDone("New")).toBe(false);
  });

  describe("browser storage", () => {
    const npub = "npub1pendinginvoice";

    beforeEach(() => {
      localStorage.clear();
    });

    it("keeps a created invoice so it can be reopened", () => {
      rememberInvoice(npub, { id: "inv-9", bolt11: "lnbc1keep", checkoutLink: null, sats: 500 });
      expect(readStoredInvoices(npub)).toEqual([{ id: "inv-9", bolt11: "lnbc1keep", checkoutLink: null, sats: 500 }]);
    });

    it("deduplicates a remembered invoice by id", () => {
      rememberInvoice(npub, { id: "inv-9", bolt11: "lnbc1keep", checkoutLink: null, sats: 500 });
      rememberInvoice(npub, { id: "inv-9", bolt11: "lnbc1again", checkoutLink: null, sats: 500 });
      expect(readStoredInvoices(npub)).toEqual([{ id: "inv-9", bolt11: "lnbc1again", checkoutLink: null, sats: 500 }]);
    });

    it("prunes stored invoices the server no longer lists", () => {
      rememberInvoice(npub, { id: "inv-1", bolt11: "lnbc1a", checkoutLink: null, sats: 500 });
      rememberInvoice(npub, { id: "inv-2", bolt11: "lnbc1b", checkoutLink: null, sats: 500 });
      expect(pruneStoredInvoices(npub, ["inv-2"]).map((row) => row.id)).toEqual(["inv-2"]);
      expect(readStoredInvoices(npub).map((row) => row.id)).toEqual(["inv-2"]);
    });

    it("dismiss hides the invoice without forgetting other patrons", () => {
      rememberInvoice(npub, { id: "inv-9", bolt11: "lnbc1keep", checkoutLink: null, sats: 500 });
      rememberInvoice("npub1other", { id: "inv-8", bolt11: "lnbc1other", checkoutLink: null, sats: 100 });
      expect(dismissInvoice(npub, "inv-9")).toEqual(["inv-9"]);
      expect(readStoredInvoices(npub)).toEqual([]);
      expect(readDismissed(npub)).toEqual(["inv-9"]);
      expect(readStoredInvoices("npub1other")).toHaveLength(1);
    });

    it("still hides a dismissed invoice after reload when the npub key is missing", () => {
      expect(dismissInvoice("", "inv-9")).toEqual(["inv-9"]);
      expect(readDismissed("")).toEqual(["inv-9"]);
      expect(readDismissed(npub)).toEqual(["inv-9"]);
    });
  });
});
