"use client";

import { lazy, Suspense } from "react";
import { useListMessages } from "@/i18n/lists";
import { usePersonalNotes } from "@/api/personalNotes";
import { cn } from "@/lib/cn";
import { litFill } from "@/components/cardStyles";
import { ChevronRight, NotebookPen, Copy } from "lucide-react";

import { useList } from "@/api/hooks";
import { useSignInHref } from "@/auth/returnTo";
import { useAuth } from "@/auth/useAuth";
import { ListBar, ListSkeleton } from "@/components/ListBar";
import { ListView, VisibilityTag } from "@/components/ListView";
import { ReaderPane, PaneHeading } from "@/components/ReaderSplit";
import { linkClasses, pageTitle } from "@/components/textStyles";
import { Button, ErrorMessage, EmptyState } from "@/components/ui";
import {
  listInView,
  NOTES_LIST_ID,
  songRefFromPath,
  songHref,
  songMatchesRef,
} from "@/lib/listContext";
import { Link, usePathname, useRouter, useSearchParams } from "@/lib/navigation";
import { usePageLoaded } from "@/lib/usePageLoaded";

const MemberList = lazy(() => import("./MemberList"));

export function ListDetailPage() {
  const id = listInView(usePathname(), useSearchParams());
  return id === NOTES_LIST_ID ? <NotesList /> : <RegularListDetailPage />;
}

function NotesList() {
  const t = useListMessages();
  const { user, loading } = useAuth();

  const signIn = useSignInHref();
  const ref = songRefFromPath(usePathname());
  const { notes, error, pending, ready } = usePersonalNotes();
  if (loading || (user && !ready && !error)) return <ListSkeleton />;
  return (
    <ReaderPane header={<ListBar />} title={t.myNotes}>
      <PaneHeading className={pageTitle}>{t.myNotes}</PaneHeading>
      {!user ? (
        <Link className={linkClasses("accent")} href={signIn}>
          {t.signInNotes}
        </Link>
      ) : (
        <>
          <div className="mt-3 mb-4 flex flex-wrap items-center gap-2 text-sm text-fg-tertiary">
            {t.songCount(notes.length)} · {pending ? t.notesPending : t.availableOffline}{" "}
            <VisibilityTag isPublic={false} />
          </div>
          {error && <ErrorMessage>{t[error]}</ErrorMessage>}
          {!notes.length && !error && (
            <EmptyState
              icon={<NotebookPen aria-hidden className="size-10" />}
              title={t.noPersonalNotes}
              description={t.notesEmptyHint}
              action={
                <Link className={linkClasses("accent")} href="/">
                  {t.browseSongs}
                </Link>
              }
            />
          )}
          <ul className="divide-y divide-line">
            {notes.map((note) => (
              <li key={note.id}>
                <Link
                  href={songHref(note, NOTES_LIST_ID)}
                  aria-current={ref && songMatchesRef(note, ref) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-control px-2 py-3",
                    litFill(Boolean(ref && songMatchesRef(note, ref))),
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate font-lyrics text-xl font-semibold"
                      lang={note.language}
                    >
                      {note.title}
                    </span>
                    <span className="block truncate text-sm text-fg-tertiary" dir="auto">
                      {note.body}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </ReaderPane>
  );
}

function RegularListDetailPage() {
  const t = useListMessages();
  const id = listInView(usePathname(), useSearchParams()) ?? undefined;
  const router = useRouter();
  const signIn = useSignInHref();
  const { user, loading: sessionLoading } = useAuth();
  const loaded = usePageLoaded();
  const { data: list, isLoading, isError } = useList(id, !sessionLoading);

  // A disabled query is not `isLoading`, so the session wait is spelled out, or
  // the page reports a list it has not asked for yet as unavailable. A list
  // already in hand (the server's read of a public one) renders at once: the
  // wait only exists so a private list is asked for with its owner's token.
  if (!list && (sessionLoading || isLoading)) return <ListSkeleton />;

  if (isError || !list) {
    return (
      <ReaderPane header={<ListBar />} title={t.listUnavailable}>
        <ErrorMessage>{t.unavailableList}</ErrorMessage>
        <Link href="/lists" className={linkClasses("accent", "mt-4 inline-block text-sm")}>
          {t.backToLists}
        </Link>
      </ReaderPane>
    );
  }

  if (!sessionLoading && user) {
    const preview = <ListView list={list} />;
    if (!loaded) return preview;
    return (
      <Suspense fallback={preview}>
        <MemberList key={list.id} list={list} isOwner={user.id === list.owner_id} />
      </Suspense>
    );
  }
  return (
    <ListView
      list={list}
      actions={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(signIn)}
          disabled={sessionLoading}
        >
          <Copy aria-hidden className="size-4" />
          {t.saveToLists}
        </Button>
      }
    />
  );
}
