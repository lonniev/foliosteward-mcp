import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttachmentsPanel } from "./components/AttachmentsPanel.tsx";
import { FolioModal } from "./components/FolioModal.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/mcp.ts")>()),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
}));

import { deleteDocument, listDocuments, type LiveDocument } from "./lib/mcp.ts";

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
