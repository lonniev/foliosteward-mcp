import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttachmentsPanel } from "./components/AttachmentsPanel.tsx";
import { BudgetsPanel } from "./components/BudgetsPanel.tsx";
import { FolioModal } from "./components/FolioModal.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/mcp.ts")>()),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
  listBudgets: vi.fn(),
  listExpenses: vi.fn(),
  budgetSummary: vi.fn(),
  deleteBudget: vi.fn(),
  deleteExpense: vi.fn(),
}));

import { budgetSummary, deleteBudget, deleteDocument, deleteExpense, listBudgets, listDocuments, listExpenses, type LiveDocument } from "./lib/mcp.ts";

const manual: LiveDocument = { id: "d1", office_id: "o1", folder_path: "/Assets", filename: "manual.pdf", title: "Loader manual", category: "manual" };
const closed = vi.fn();

function show() {
  render(
    <FolioModal title="Edit Task" onClose={closed}>
      <AttachmentsPanel officeId="o1" subjectRef="folio://office/o1/task/t1" kind="task" name="Mend" canWrite />
    </FolioModal>,
  );
}

describe("deleting a file", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listDocuments).mockResolvedValue({ success: true, total: 1, limit: 20, offset: 0, rows: [manual] });
    vi.mocked(deleteDocument).mockResolvedValue({ success: true } as Awaited<ReturnType<typeof deleteDocument>>);
  });

  it("asks first, and Cancel or Escape keeps the file and the dialog behind", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog", { name: "Delete this file?" })).toHaveTextContent("Loader manual");
    await userEvent.keyboard("{Escape}");
    expect(closed).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Delete this file?" })).toBeNull();
    expect(deleteDocument).not.toHaveBeenCalled();
  });

  it("deletes once confirmed, then reads the list again", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete file" }));
    await waitFor(() => expect(deleteDocument).toHaveBeenCalledWith("d1"));
    await waitFor(() => expect(listDocuments).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog", { name: "Delete this file?" })).toBeNull();
  });

  it("stays open and says why when the delete fails", async () => {
    vi.mocked(deleteDocument).mockRejectedValue(new Error("offline"));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete file" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Delete this file?" })).toBeInTheDocument();
  });
});

describe("deleting an expense or a budget", () => {
  const page = (rows: unknown[]) => ({ success: true, total: rows.length, limit: 50, offset: 0, rows }) as never;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listDocuments).mockResolvedValue(page([]));
    vi.mocked(listExpenses).mockResolvedValue(page([{ id: "e1", office_id: "o1", description: "Gate hinges", status: "paid", amount_usd: 40, fiscal_year: 2026, category: "other" }]));
    vi.mocked(listBudgets).mockResolvedValue(page([{ id: "b1", office_id: "o1", category: "grounds_landscaping", budgeted_usd: 100, fiscal_year: 2026 }]));
    vi.mocked(budgetSummary).mockResolvedValue({ success: true, office_id: "o1", fiscal_year: 2026, rows: [], total: {} } as never);
    render(<BudgetsPanel officeId="o1" canWrite />);
  });

  it.each([
    ["expense", "Delete Gate hinges", "Gate hinges", deleteExpense, "e1"],
    ["budget", "Delete grounds landscaping", "grounds landscaping", deleteBudget, "b1"],
  ] as const)("asks before the %s goes", async (noun, button, name, call, id) => {
    await userEvent.click(await screen.findByRole("button", { name: button }));
    expect(screen.getByRole("dialog", { name: `Delete this ${noun}?` })).toHaveTextContent(name);
    expect(call).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: `Delete ${noun}` }));
    await waitFor(() => expect(call).toHaveBeenCalledWith(id));
  });
});
