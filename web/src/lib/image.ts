/**
 * The edge of the square the API is sent, in pixels: the smallest still sharp
 * at the largest size an avatar is drawn, on a 3x screen.
 *
 * Mirrors `imaging.StoredEdge` (Go); the smaller of the two wins. Change both.
 */
export const AVATAR_SIZE = 256;

/** JPEG quality for that square. */
const AVATAR_QUALITY = 0.85;

/**
 * The largest file worth decoding, in megabytes. Larger ones are refused before
 * `createImageBitmap`, which can run a phone's tab out of memory. Exported so the
 * refusal message names the same number.
 */
export const MAX_SOURCE_MB = 20;

const MAX_SOURCE_BYTES = MAX_SOURCE_MB * 1024 * 1024;

/**
 * The names the failures here carry. Pages match on them, since `errorMessage`
 * only passes through the API's own messages; two names because the advice differs.
 */
export const IMAGE_UNREADABLE_ERROR = "ImageUnreadableError";
export const IMAGE_TOO_LARGE_ERROR = "ImageTooLargeError";

function named(name: string, cause: unknown): Error {
  const error = new Error("That image could not be prepared.", { cause });
  error.name = name;
  return error;
}

function unreadable(cause: unknown): Error {
  return named(IMAGE_UNREADABLE_ERROR, cause);
}

export interface Framing {
  x: number;
  y: number;
  zoom: number;
}

export const centered: Framing = { x: 0.5, y: 0.5, zoom: 1 };

// Keep the focal point in source coordinates as the zoom changes.
export function coverRect(width: number, height: number, frame = centered) {
  const size = Math.max(1, Math.round(Math.min(width, height) / frame.zoom));
  const start = (length: number, center: number) =>
    Math.min(length - size, Math.max(0, Math.round(center * length - size / 2)));
  return { x: start(width, frame.x), y: start(height, frame.y), size };
}

export async function decodePhoto(file: Blob) {
  if (file.size > MAX_SOURCE_BYTES) {
    throw named(IMAGE_TOO_LARGE_ERROR, `file is ${file.size} bytes`);
  }

  try {
    // Explicit: both re-encodes strip EXIF, so without it phone portraits are
    // stored on their side.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (caught) {
    // Also a HEIC photo in a browser with no decoder for it.
    throw unreadable(caught);
  }
}

// The preview canvas is also the upload source. Never send the uncropped file.
export function drawPhoto(canvas: HTMLCanvasElement, bitmap: ImageBitmap, frame = centered) {
  const { x, y, size } = coverRect(bitmap.width, bitmap.height, frame);
  const edge = Math.min(AVATAR_SIZE, size);
  canvas.width = canvas.height = edge;
  const context = canvas.getContext("2d");
  if (!context) throw unreadable("no 2d context");
  context.fillStyle = "white";
  context.fillRect(0, 0, edge, edge);
  // The server also converts to grayscale for browsers without canvas filters.
  context.filter = "grayscale(1)";
  context.drawImage(bitmap, x, y, size, size, 0, 0, edge, edge);
}

export function encodePhoto(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(unreadable("toBlob returned nothing"))),
      "image/jpeg",
      AVATAR_QUALITY,
    );
  });
}
