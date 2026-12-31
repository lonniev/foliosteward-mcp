import { describe, expect, it } from "vitest";
import {
  clampDialogRect,
  defaultDialogRect,
  moveDialogRect,
  resizeDialogRect,
} from "./dialogRect.ts";

const viewport = { width: 1024, height: 768 };

describe("dialog rect", () => {
  it("centers a wide default inside the viewport", () => {
    const rect = defaultDialogRect(viewport, true);
    expect(rect.width).toBe(832);
    expect(rect.x).toBeGreaterThanOrEqual(12);
    expect(rect.y).toBeGreaterThanOrEqual(12);
    expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width - 12);
    expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height - 12);
  });

  it("clamps a drag that would leave the viewport", () => {
    const start = { x: 100, y: 80, width: 480, height: 400 };
    const moved = moveDialogRect(start, 800, 800, viewport);
    expect(moved.x + moved.width).toBeLessThanOrEqual(viewport.width - 12);
    expect(moved.y + moved.height).toBeLessThanOrEqual(viewport.height - 12);
  });

  it("resizes from the south-east corner and stays on screen", () => {
    const start = { x: 40, y: 40, width: 400, height: 360 };
    const next = resizeDialogRect(start, "se", 80, 40, viewport);
    expect(next.width).toBe(480);
    expect(next.height).toBe(400);
    const clamped = clampDialogRect({ x: -40, y: -20, width: 2000, height: 2000 }, viewport);
    expect(clamped.width).toBe(viewport.width - 24);
    expect(clamped.height).toBe(viewport.height - 24);
  });
});
