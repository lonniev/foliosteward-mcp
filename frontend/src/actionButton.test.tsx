import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActionButton } from "./components/ActionButton.tsx";

describe("ActionButton", () => {
  it("names an icon-only button for screen readers and on hover", () => {
    render(<ActionButton action="edit" label="Edit" aria-label="Edit Mend the gate" />);
    const button = screen.getByRole("button", { name: "Edit Mend the gate" });
    expect(button).toHaveAttribute("title", "Edit Mend the gate");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("keeps its words beside the icon when it has them", () => {
    render(<ActionButton action="save" accent type="submit">Save</ActionButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveClass("chip-accent");
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveTextContent("Save");
  });
});
