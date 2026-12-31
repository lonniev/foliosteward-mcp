import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FolioDialog } from "./components/FolioDialog.tsx";

describe("folio dialog", () => {
  it("drags by the header and remembers the new position", async () => {
    localStorage.removeItem("foliosteward:dialog-rect:drag-test");
    render(
      <FolioDialog title="Move me" onClose={() => undefined} storageKey="foliosteward:dialog-rect:drag-test">
        <p>Body</p>
      </FolioDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Move me" });
    const head = dialog.querySelector(".folio-dialog-head") as HTMLElement;
    const startLeft = Number.parseFloat(dialog.style.left);
    const startTop = Number.parseFloat(dialog.style.top);
    fireEvent.pointerDown(head, { clientX: 200, clientY: 120, pointerId: 1 });
    fireEvent.pointerMove(head, { clientX: 240, clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(head, { clientX: 240, clientY: 150, pointerId: 1 });
    expect(Number.parseFloat(dialog.style.left)).toBe(startLeft + 40);
    expect(Number.parseFloat(dialog.style.top)).toBe(startTop + 30);
    const stored = JSON.parse(localStorage.getItem("foliosteward:dialog-rect:drag-test") || "{}") as { x: number; y: number };
    expect(stored.x).toBe(startLeft + 40);
    expect(stored.y).toBe(startTop + 30);
  });

  it("resizes from the south-east corner", () => {
    render(
      <FolioDialog title="Resize me" onClose={() => undefined} wide storageKey="foliosteward:dialog-rect:resize-test">
        <p>Body</p>
      </FolioDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Resize me" });
    const handle = screen.getByRole("button", { name: "Resize se" });
    const startWidth = Number.parseFloat(dialog.style.width);
    const startHeight = Number.parseFloat(dialog.style.height);
    fireEvent.pointerDown(handle, { clientX: 400, clientY: 400, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 450, clientY: 430, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 450, clientY: 430, pointerId: 1 });
    expect(Number.parseFloat(dialog.style.width)).toBe(startWidth + 50);
    expect(Number.parseFloat(dialog.style.height)).toBe(startHeight + 30);
  });

  it("expands and restores", async () => {
    render(
      <FolioDialog title="Expand me" onClose={() => undefined}>
        <p>Body</p>
      </FolioDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Expand me" });
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(dialog.className).toMatch(/folio-dialog-full/);
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(dialog.className).not.toMatch(/folio-dialog-full/);
  });
});
