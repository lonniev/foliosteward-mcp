import { act, render, screen, waitFor } from "@testing-library/react";
import { setStoredNpub } from "@tollbooth-dpyc/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoiceStorageKey, rememberInvoice } from "../lib/pendingInvoice.ts";
import { PendingInvoice } from "./PendingInvoice.tsx";

const NPUB = "npub1pendinginvoiceui";

const balance = {
  bal: null as { pending_invoices?: number; pending_invoice_ids?: string[]; balance_api_sats?: number } | null,
  refresh: vi.fn(async () => undefined),
};

vi.mock("@tollbooth-dpyc/web/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tollbooth-dpyc/web/react")>();
  return {
    ...actual,
    useBalance: () => ({
      bal: balance.bal,
      error: null,
      sats: balance.bal?.balance_api_sats ?? null,
      refresh: balance.refresh,
    }),
    InvoiceQr: () => null,
  };
});

function storeTwo() {
  rememberInvoice(NPUB, { id: "inv-1", bolt11: "lnbc1one", checkoutLink: null, sats: 500 });
  rememberInvoice(NPUB, { id: "inv-2", bolt11: "lnbc1two", checkoutLink: null, sats: 500 });
}

beforeEach(() => {
  localStorage.clear();
  setStoredNpub(NPUB);
  balance.bal = null;
  balance.refresh.mockClear();
});

afterEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("preview: Horizon MCP is not connected"))),
  );
});

describe("PendingInvoice", () => {
  it("hides and prunes stored invoices when the balance reports none pending", async () => {
    storeTwo();
    balance.bal = { pending_invoices: 0, balance_api_sats: 500 };
    render(<PendingInvoice />);
    expect(screen.queryByRole("region", { name: "Pending invoice" })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(invoiceStorageKey(NPUB)) ?? "[]")).toEqual([]);
    });
  });

  it("keeps only the invoice the balance still lists as pending", async () => {
    storeTwo();
    balance.bal = { pending_invoices: 1, pending_invoice_ids: ["inv-2"], balance_api_sats: 0 };
    render(<PendingInvoice />);
    expect(await screen.findByText("500 sats awaiting payment.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Pay" })).toHaveLength(1);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(invoiceStorageKey(NPUB)) ?? "[]").map((row: { id: string }) => row.id)).toEqual([
        "inv-2",
      ]);
    });
  });

  it("forgets an invoice as soon as Wallet check_payment reports it settled", async () => {
    rememberInvoice(NPUB, { id: "inv-1", bolt11: "lnbc1one", checkoutLink: null, sats: 500 });
    balance.bal = { pending_invoices: 1, pending_invoice_ids: ["inv-1"], balance_api_sats: 0 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            result: { content: [{ type: "text", text: JSON.stringify({ status: "Settled", invoice_id: "inv-1" }) }] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    render(<PendingInvoice />);
    expect(await screen.findByRole("region", { name: "Pending invoice" })).toBeInTheDocument();

    await act(async () => {
      await window.fetch("/mcp", {
        method: "POST",
        body: JSON.stringify({
          jsonrpc: "2.0",
          method: "tools/call",
          params: { name: "foliosteward_check_payment", arguments: { invoice_id: "inv-1" } },
        }),
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Pending invoice" })).not.toBeInTheDocument();
    });
    expect(JSON.parse(localStorage.getItem(invoiceStorageKey(NPUB)) ?? "[]")).toEqual([]);
  });
});
