"use client";

import { useMessages } from "@/i18n/client";
import { useState, type SubmitEvent } from "react";
import { ChevronRight, ListMusic, NotebookPen, Plus } from "lucide-react";

import { usePersonalNotes } from "@/api/personalNotes";
import { errorMessage } from "@/api/client";
import { useLists } from "@/api/hooks";
import { useCreateList } from "@/api/listMutations";
import { VisibilityTag } from "@/components/ListView";
import { cardChrome, cardHover } from "@/components/cardStyles";
import { PageHeader } from "@/components/PageHeader";
import { PageTitle } from "@/components/PageTitle";
import { Page } from "@/components/Page";
import { Button, ErrorMessage, Field, Input, Sheet, Skeletons } from "@/components/ui";
import { cn } from "@/lib/cn";
import { NOTES_LIST_ID, listHref } from "@/lib/listContext";
import { Link } from "@/lib/navigation";

export function ListsPage() {
  const t = useMessages();

  const { data, isLoading, isError, error: loadError } = useLists(true);
  const createList = useCreateList();
  const { notes, pending, error: notesError } = usePersonalNotes();
  const myNotes = {
    id: NOTES_LIST_ID,
    name: t.myNotes,
    item_count: notes.length,
    is_public: false,
    description: pending ? t.notesPending : null,
  };

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const onCreate = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    try {
      await createList.mutateAsync({ name: name.trim() });
      setName("");
      setCreating(false);
    } catch (caught) {
      setError(errorMessage(t, caught, t.createListFailed));
    }
  };

  return (
    <Page width="content">
      <PageTitle name={t.yourLists} />
      <PageHeader
        title={t.yourLists}
        className="mb-6"
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden className="turn-icon size-4" />
            {t.newList}
          </Button>
        }
      />

      {isLoading && <Skeletons count={3} className="h-20 w-full" />}

      {/* A failed refetch keeps the lists in hand and says nothing. */}
      {isError && !data && (
        <ErrorMessage>{errorMessage(t, loadError, t.loadListsFailed)}</ErrorMessage>
      )}

      {notesError && <ErrorMessage>{t[notesError]}</ErrorMessage>}
      <ul className="space-y-3">
        {[myNotes, ...(data?.data ?? [])].map((list) => (
          <li key={list.id}>
            <Link
              href={listHref(list.id)}
              className={cn(cardChrome, cardHover, "group flex items-center gap-3 bg-surface p-4")}
            >
              <span
                aria-hidden
                // Swaps to the surface under the pointer, where the card takes
                // the tile's own tint and would swallow it.
                className="flex size-11 shrink-0 items-center justify-center rounded-control bg-accent-subtle text-fg-accent-subtle transition-colors group-hover:bg-surface"
              >
                {list.id === NOTES_LIST_ID ? (
                  <NotebookPen className="size-5" />
                ) : (
                  <ListMusic className="size-5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold">{list.name}</h2>
                <p className="mt-0.5 truncate text-sm text-fg-muted">
                  <span>{t.songCount(list.item_count)}</span>
                  {list.description && <span> · {list.description}</span>}
                </p>
              </div>
              <VisibilityTag isPublic={list.is_public} />
              <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
            </Link>
          </li>
        ))}
      </ul>

      <Sheet open={creating} onClose={() => setCreating(false)} title={t.newList}>
        <form onSubmit={onCreate} className="space-y-4">
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Field label={t.name} htmlFor="list-name">
            <Input
              id="list-name"
              required
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.listExample}
            />
          </Field>
          <Button type="submit" className="w-full" loading={createList.isPending}>
            {t.createList}
          </Button>
        </form>
      </Sheet>
    </Page>
  );
}
