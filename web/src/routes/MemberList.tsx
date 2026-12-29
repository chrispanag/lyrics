import { lazy, memo, Suspense, useState } from "react";
import { Copy, Globe, Link2, Lock, Share2, Trash } from "lucide-react";

import { useMessages } from "@/i18n/client";
import { ApiError, errorMessage } from "@/api/client";
import {
  useCopyList,
  useDeleteList,
  useRemoveSongFromList,
  useReorderList,
  useUpdateList,
} from "@/api/listMutations";
import { ListView } from "@/components/ListView";
import { songStack, songStackBleedStart } from "@/components/cardStyles";
import { SongRow } from "@/components/SongRow";
import { cn } from "@/lib/cn";
import { paneActionLabel } from "@/components/buttonStyles";
import { MenuItem, MoreActionsMenu } from "@/components/MoreActionsMenu";
import { Button, ConfirmSheet, ErrorMessage, Field, Input, Sheet } from "@/components/ui";
import { listHref, songHref, songRefFromPath, songRefHref } from "@/lib/listContext";
import type { Song, SongList } from "@/lib/types";
import { usePathname, useRouter } from "@/lib/navigation";

const SortableSongList = lazy(() =>
  import("@/components/SortableSongList").then((m) => ({ default: m.SortableSongList })),
);

export default function MemberList({ list, isOwner }: { list: SongList; isOwner: boolean }) {
  const t = useMessages();
  const openSong = songRefFromPath(usePathname());
  const router = useRouter();
  const updateList = useUpdateList(list.id);
  const deleteList = useDeleteList();
  const copyList = useCopyList();
  const reorderList = useReorderList(list.id);
  const removeSong = useRemoveSongFromList(list.id);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [linkState, setLinkState] = useState<"idle" | "copied" | "failed">("idle");
  const [naming, setNaming] = useState(false);
  const [copyName, setCopyName] = useState("");
  const [copyError, setCopyError] = useState("");
  const { mutate: onReorder } = reorderList;
  const { mutate: removeFromList } = removeSong;

  const songs = list.songs ?? [];
  const pendingRemoval = removeSong.isPending ? removeSong.variables : undefined;
  const [VisibilityIcon, visibilityAction] = list.is_public
    ? [Lock, t.makePrivate]
    : [Globe, t.makePublic];
  const shareUrl = `${window.location.origin}${listHref(list.id)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkState("copied");
    } catch {
      setLinkState("failed");
    }
  };

  const saveCopy = async (name?: string) => {
    setCopyError("");
    try {
      const copied = await copyList.mutateAsync({ id: list.id, name });
      setNaming(false);
      router.push(openSong ? songHref({ slug: openSong }, copied.id) : listHref(copied.id));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setCopyName(name ?? list.name);
        setNaming(true);
      }
      setCopyError(errorMessage(t, caught, t.copyListFailed));
    }
  };

  const actions = (
    <>
      {!isOwner && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void saveCopy()}
          loading={copyList.isPending}
        >
          <Copy aria-hidden className="size-4" />
          {t.saveToLists}
        </Button>
      )}

      {isOwner && (
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setLinkState("idle");
              setSharing(true);
            }}
          >
            <Share2 aria-hidden className="size-4" />
            <span className={paneActionLabel}>{t.share}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => updateList.mutate({ is_public: !list.is_public })}
            loading={updateList.isPending}
          >
            <VisibilityIcon aria-hidden className="size-4" />
            {visibilityAction}
          </Button>

          <MoreActionsMenu>
            {!list.is_default && (
              <MenuItem icon={Trash} danger onSelect={() => setConfirmDelete(true)}>
                {t.deleteList}
              </MenuItem>
            )}
          </MoreActionsMenu>
        </>
      )}
    </>
  );

  const rows = isOwner ? (
    <OwnerRows
      songs={songs}
      listId={list.id}
      onRemove={removeFromList}
      pendingRemoval={pendingRemoval}
    />
  ) : undefined;
  return (
    <ListView
      list={list}
      actions={actions}
      isOwner={isOwner}
      copyError={naming ? "" : copyError}
      rows={
        isOwner && songs.length > 1 ? (
          <Suspense fallback={rows}>
            <SortableSongList
              songs={songs}
              listId={list.id}
              onReorder={onReorder}
              onRemove={removeFromList}
              pendingRemoval={pendingRemoval}
            />
          </Suspense>
        ) : (
          rows
        )
      }
    >
      {reorderList.isError && (
        <div className="mt-3">
          <ErrorMessage>{t.orderFailed}</ErrorMessage>
        </div>
      )}

      {removeSong.isError && (
        <div className="mt-3">
          <ErrorMessage>{errorMessage(t, removeSong.error, t.removeSongFailed)}</ErrorMessage>
        </div>
      )}

      <Sheet open={sharing} onClose={() => setSharing(false)} title={t.shareList}>
        {list.is_public ? (
          <div className="space-y-4">
            <p className="text-sm text-fg-tertiary">{t.sharedList(list.name)}</p>
            <Input
              readOnly
              aria-label={t.listLink}
              value={shareUrl}
              onFocus={(event) => event.target.select()}
            />
            {linkState === "failed" && <ErrorMessage>{t.copyFailed}</ErrorMessage>}
            <Button className="w-full" onClick={() => void copyLink()}>
              <Link2 aria-hidden className="size-4" />
              {linkState === "copied" ? t.linkCopied : t.copyLink}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-fg-tertiary">{t.privateList(list.name)}</p>
            <Button
              className="w-full"
              loading={updateList.isPending}
              onClick={() => updateList.mutate({ is_public: true })}
            >
              <Globe aria-hidden className="size-4" />
              {t.publish}
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet
        open={naming}
        onClose={() => {
          setNaming(false);
          setCopyError("");
        }}
        title={t.nameCopy}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveCopy(copyName.trim());
          }}
        >
          {copyError && <ErrorMessage>{copyError}</ErrorMessage>}
          <Field label={t.name} htmlFor="copy-name">
            <Input
              id="copy-name"
              required
              autoFocus
              value={copyName}
              onChange={(event) => setCopyName(event.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full" loading={copyList.isPending}>
            {t.saveToLists}
          </Button>
        </form>
      </Sheet>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t.confirmDeleteList}
        pending={deleteList.isPending}
        onConfirm={() =>
          deleteList.mutate(list.id, {
            onSuccess: () => router.replace(openSong ? songRefHref(openSong) : "/lists"),
          })
        }
      >
        {t.removeList(list.name)}
      </ConfirmSheet>
    </ListView>
  );
}

const OwnerRows = memo(function OwnerRows({
  songs,
  listId,
  onRemove,
  pendingRemoval,
}: {
  songs: Song[];
  listId: string;
  onRemove: (songId: string) => void;
  pendingRemoval: string | undefined;
}) {
  return (
    <ul className={cn(songStack, songStackBleedStart)}>
      {songs.map((song) => (
        <li key={song.id}>
          <SongRow
            song={song}
            listId={listId}
            onRemove={onRemove}
            pendingRemoval={pendingRemoval}
          />
        </li>
      ))}
    </ul>
  );
});
