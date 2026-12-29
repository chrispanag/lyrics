import { useMessages } from "@/i18n/client";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { memo } from "react";

import { rowControlChrome } from "./buttonStyles";
import { songStack } from "./cardStyles";
import { SongRow } from "./SongRow";
import { cn } from "@/lib/cn";
import { verticalWithinList } from "@/lib/dragBounds";
import { listOrder, type ListOrder } from "@/api/listMutations";
import type { Song } from "@/lib/types";

export const SortableSongList = memo(function SortableSongList({
  songs,
  listId,
  onReorder,
  onRemove,
  pendingRemoval,
}: {
  songs: Song[];
  listId: string;
  onReorder: (order: ListOrder) => void;
  onRemove: (songId: string) => void;
  pendingRemoval?: string | undefined;
}) {
  const t = useMessages();
  const position = (id: string | number) =>
    t.position(songs.findIndex((song) => song.id === id) + 1, songs.length);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;

    const ids = songs.map((song) => song.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;

    onReorder(listOrder(arrayMove(ids, from, to), String(active.id)));
  };

  return (
    <DndContext
      accessibility={{
        screenReaderInstructions: { draggable: t.dragInstructions },
        announcements: {
          onDragStart: () => t.dragStart,
          onDragOver: ({ over }) => (over ? t.dragPosition(position(over.id)) : undefined),
          onDragEnd: ({ over }) => (over ? t.dragEnd(position(over.id)) : t.dragCancel),
          onDragCancel: () => t.dragCancel,
        },
      }}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalWithinList]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={songs.map((song) => song.id)} strategy={verticalListSortingStrategy}>
        <ul className={songStack}>
          {songs.map((song) => (
            <SortableRow
              key={song.id}
              song={song}
              listId={listId}
              onRemove={onRemove}
              pendingRemoval={pendingRemoval}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
});

function SortableRow({
  song,
  listId,
  onRemove,
  pendingRemoval,
}: {
  song: Song;
  listId: string;
  onRemove: (songId: string) => void;
  pendingRemoval?: string | undefined;
}) {
  const t = useMessages();

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: song.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "relative z-raised opacity-80" : undefined}
    >
      <SongRow
        song={song}
        listId={listId}
        onRemove={onRemove}
        pendingRemoval={pendingRemoval}
        handle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            aria-label={t.reorder(song.title)}
            className={cn(
              rowControlChrome,
              "cursor-grab touch-none hover:bg-subtle hover:text-fg-secondary focus-visible:ring-focus active:cursor-grabbing",
            )}
            {...attributes}
            {...listeners}
          >
            <GripVertical aria-hidden className="size-5" />
          </button>
        }
      />
    </li>
  );
}
