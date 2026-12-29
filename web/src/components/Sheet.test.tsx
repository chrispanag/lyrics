import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Input, Sheet } from "./ui";
import { modalIsOpen } from "@/lib/modal";

function Harness({ onClose, mounted = true }: { onClose?: () => void; mounted?: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    onClose?.();
    setOpen(false);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {(mounted || open) && (
        <Sheet open={open} onClose={close} title="Example">
          <Input autoFocus aria-label="Name" />
          <select aria-label="Sort">
            <option>Title</option>
            <option>Newest</option>
          </select>
        </Sheet>
      )}
    </>
  );
}

describe("Sheet", () => {
  it("is a modal dialog named by its heading only while open", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(modalIsOpen()).toBe(false);

    await user.click(screen.getByRole("button", { name: "Open" }));

    expect(screen.getByRole("dialog", { name: "Example" })).toBeInTheDocument();
    expect(modalIsOpen()).toBe(true);
    expect(document.body.style.overflow).toBe("");
  });

  it("starts on an `autoFocus` field and hands focus back to the opener", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });

    await user.click(opener);
    expect(screen.getByLabelText("Name")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Κλείσιμο" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
    expect(modalIsOpen()).toBe(false);
  });

  it("hands focus back when its caller unmounts it", async () => {
    const user = userEvent.setup();
    render(<Harness mounted={false} />);
    const opener = screen.getByRole("button", { name: "Open" });

    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Κλείσιμο" }));

    expect(opener).toHaveFocus();
  });

  it("reports Escape through onClose, once", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.keyboard("{Escape}");

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("button", { name: "Κλείσιμο" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("stays open through Strict Mode's remount", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <StrictMode>
        <Harness onClose={onClose} mounted={false} />
      </StrictMode>,
    );

    await user.click(screen.getByRole("button", { name: "Open" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes on a press and release on the dimmed area, not on a drag that ends there", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog");
    const dim = dialog.querySelector("[data-dialog-dismiss]");
    if (!dim) throw new Error("no dismiss layer");

    fireEvent.click(dim.parentElement as Element);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(dim);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps Home and End from the page, but not from a text field", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open" }));

    expect(
      fireEvent.keyDown(screen.getByRole("button", { name: "Κλείσιμο" }), { key: "End" }),
    ).toBe(false);
    expect(fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Home" })).toBe(true);
    expect(fireEvent.keyDown(screen.getByLabelText("Sort"), { key: "End" })).toBe(true);
  });

  it("keeps Home and End from the page while focus is on the body", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open" }));

    expect(fireEvent.keyDown(document.body, { key: "End" })).toBe(false);

    await user.keyboard("{Escape}");
    expect(fireEvent.keyDown(document.body, { key: "End" })).toBe(true);
  });
});
