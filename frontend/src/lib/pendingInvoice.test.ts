import { describe, expect, it } from "vitest";
import { invoiceFromPurchase, purchaseFromMcpBody, requestLooksLikePurchase } from "./pendingInvoice.ts";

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
});
