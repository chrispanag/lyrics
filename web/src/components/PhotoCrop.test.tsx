import { renderWithProviders as render } from "@/test/render";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { stubImagePipeline } from "@/test/canvas";
import { PhotoCrop } from "./PhotoCrop";

it("drags within image bounds, zooms, nudges and resets the actual upload canvas", async () => {
  const stub = stubImagePipeline();
  const apply = vi.fn();
  render(
    <PhotoCrop
      source={new Blob(["portrait"])}
      onApply={apply}
      onCancel={vi.fn()}
      onError={vi.fn()}
    />,
  );
  const preview = screen.getByLabelText("Circular photo preview");
  await waitFor(() => expect(stub.draws.at(-1)?.slice(0, 4)).toEqual([200, 0, 800, 800]));
  expect(preview).toHaveClass("grayscale");
  expect((preview as HTMLCanvasElement).getContext("2d")?.filter).toBe("none");
  Object.defineProperty(preview, "setPointerCapture", { value: vi.fn() });
  vi.spyOn(preview, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 200));
  fireEvent.pointerDown(preview, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(preview, { pointerId: 1, clientX: 240, clientY: 100 });
  expect(stub.draws.at(-1)?.slice(0, 4)).toEqual([0, 0, 800, 800]);
  fireEvent.lostPointerCapture(preview, { pointerId: 1 });
  fireEvent.pointerMove(preview, { pointerId: 1, clientX: 0, clientY: 0 });
  expect(stub.draws.at(-1)?.[0]).toBe(0);
  await userEvent.click(screen.getByRole("button", { name: "Reset" }));
  fireEvent.change(screen.getByRole("slider"), { target: { value: "2" } });
  expect(stub.draws.at(-1)?.slice(0, 4)).toEqual([400, 200, 400, 400]);
  await userEvent.click(screen.getByRole("button", { name: "Move photo up" }));
  expect(stub.draws.at(-1)?.slice(0, 4)).toEqual([400, 220, 400, 400]);
  expect(apply).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Use photo" }));
  expect(apply).toHaveBeenCalledWith(stub.output);
});
