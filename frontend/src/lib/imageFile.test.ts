import { describe, expect, it } from "vitest";
import { imageMime, isImageFile } from "./imageFile.ts";

describe("iPad photo files", () => {
  it("accepts a JPEG and a nameless HEIC from the camera roll", () => {
    expect(isImageFile(new File(["x"], "att.MoQ_photo.jpeg", { type: "image/jpeg" }))).toBe(true);
    expect(isImageFile(new File(["x"], "IMG_1001.HEIC", { type: "" }))).toBe(true);
    expect(isImageFile(new File(["x"], "notes.pdf", { type: "application/pdf" }))).toBe(false);
    expect(imageMime(new File(["x"], "IMG_1001.HEIC", { type: "" }))).toBe("image/heic");
  });
});
