"use client";

import { useMessages } from "@/i18n/client";
import { useEffectEvent, useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from "lucide-react";
import { Button, Sheet } from "@/components/ui";
import {
  centered,
  coverRect,
  decodePhoto,
  drawPhoto,
  encodePhoto,
  type Framing,
} from "@/lib/image";

interface Props {
  source: Blob | string;
  onApply: (jpeg: Blob) => void;
  onCancel: () => void;
  onError: (error: unknown) => void;
}

async function loadPhoto(source: Props["source"]) {
  if (typeof source !== "string") return decodePhoto(source);
  const response = await fetch(source);
  if (!response.ok) throw new Error("Could not load photo");
  return decodePhoto(await response.blob());
}

export function PhotoCrop({ source, onApply, onCancel, onError }: Props) {
  const t = useMessages();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap>();
  const [frame, setFrame] = useState(centered);
  const [saving, setSaving] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; frame: Framing } | null>(null);
  const fail = useEffectEvent(onError);
  useEffect(() => {
    let disposed = false;
    let image: ImageBitmap | undefined;
    loadPhoto(source).then(
      (result) => {
        if (disposed) {
          result.close();
          return;
        }
        image = result;
        setBitmap(result);
      },
      (error) => {
        if (!disposed) fail(error);
      },
    );
    return () => {
      disposed = true;
      image?.close();
    };
  }, [source]);

  useEffect(() => {
    if (!bitmap || !canvas.current) return;
    try {
      drawPhoto(canvas.current, bitmap, frame);
    } catch (error) {
      fail(error);
    }
  }, [bitmap, frame]);

  function move(start: Framing, dx: number, dy: number) {
    if (!bitmap) return;
    const { width, height } = bitmap;
    const { x, y, size } = coverRect(width, height, start);
    const focus = (pos: number, length: number, delta: number) =>
      Math.max(size / 2, Math.min(length - size / 2, pos + size / 2 - delta * size)) / length;
    setFrame({ ...start, x: focus(x, width, dx), y: focus(y, height, dy) });
  }

  function pan(event: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const edge = event.currentTarget.getBoundingClientRect().width;
    move(start.frame, (event.clientX - start.x) / edge, (event.clientY - start.y) / edge);
  }

  async function apply() {
    if (!canvas.current || !bitmap) return;
    setSaving(true);
    try {
      onApply(await encodePhoto(canvas.current));
    } catch (error) {
      onError(error);
    }
  }

  return (
    <Sheet
      open
      title={t.adjustPhoto}
      onClose={() => {
        if (!saving) onCancel();
      }}
    >
      <div className="space-y-5">
        <canvas
          ref={canvas}
          aria-label={t.photoPreview}
          className="mx-auto block aspect-square w-full max-w-64 touch-none cursor-grab rounded-full bg-muted object-cover grayscale ring-1 ring-line active:cursor-grabbing"
          onPointerDown={(event) => {
            if (drag.current || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, frame };
          }}
          onPointerMove={pan}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        <p className="text-center text-sm text-fg-muted">{t.photoHint}</p>
        <label className="flex items-center gap-3 text-sm font-medium">
          {t.zoom}
          <input
            className="min-w-0 flex-1 accent-accent"
            type="range"
            min="1"
            max="4"
            step="0.05"
            value={frame.zoom}
            aria-valuetext={`${Math.round(frame.zoom * 100)}%`}
            onChange={(event) => setFrame({ ...frame, zoom: event.currentTarget.valueAsNumber })}
          />
          <span className="w-12 text-right tabular-nums">{Math.round(frame.zoom * 100)}%</span>
        </label>
        <div className="flex justify-center gap-2">
          {(
            [
              ["left", ArrowLeft, -1, 0],
              ["up", ArrowUp, 0, -1],
              ["down", ArrowDown, 0, 1],
              ["right", ArrowRight, 1, 0],
            ] as const
          ).map(([name, Icon, x, y]) => (
            <Button
              key={name}
              type="button"
              size="icon"
              variant="secondary"
              aria-label={t.movePhoto[name]}
              onClick={() => move(frame, x * 0.05, y * 0.05)}
            >
              <Icon aria-hidden className="size-4" />
            </Button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => setFrame(centered)}>
            {t.reset}
          </Button>
          <Button type="button" disabled={!bitmap} loading={saving} onClick={() => void apply()}>
            {t.usePhoto}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
