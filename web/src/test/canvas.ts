import { vi } from "vitest";

export interface ImagePipelineStub {
  decoded: ImageBitmapOptions[];
  canvases: [number, number][];
  draws: number[][];
  output: Blob;
}

export function stubImagePipeline(
  source: { width: number; height: number } = { width: 1200, height: 800 },
): ImagePipelineStub {
  const stub: ImagePipelineStub = {
    decoded: [],
    canvases: [],
    draws: [],
    output: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }),
  };

  vi.stubGlobal(
    "createImageBitmap",
    vi.fn((_source: Blob, options?: ImageBitmapOptions) => {
      stub.decoded.push(options ?? {});
      return Promise.resolve({
        width: source.width,
        height: source.height,
        close: () => {},
      } as ImageBitmap);
    }),
  );

  const context = {
    filter: "none",
    fillRect: () => {},
    drawImage: (_image: unknown, ...rest: number[]) => stub.draws.push(rest),
  } as unknown as CanvasRenderingContext2D;

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    stub.canvases.push([this.width, this.height]);
    return context;
  });

  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
    callback(stub.output),
  );

  return stub;
}
