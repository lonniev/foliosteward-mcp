import { screen, waitFor } from "@testing-library/react";

/** The Family Office picker, once the offices have arrived. */
export async function officePicker(): Promise<HTMLElement> {
  const picker = await screen.findByLabelText("Principal / Family Office");
  await waitFor(() => {
    if (picker.querySelectorAll("option").length < 2) throw new Error("The offices have not arrived.");
  });
  return picker;
}
