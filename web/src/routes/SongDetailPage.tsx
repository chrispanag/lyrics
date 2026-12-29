"use client";

import { useMessages } from "@/i18n/client";
import {
  lazy,
  memo,
  Suspense,
  type ReactElement,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ChartColumn, ListPlus, Pencil, Play, SixteenthNotes, X } from "lucide-react";

import { usePersonalNotes } from "@/api/personalNotes";
import { AddNote, NotePreview } from "@/components/PersonalNote";
import { errorMessage } from "@/api/client";
import { useSong } from "@/api/hooks";
import { useRecordSongClick } from "@/api/recordSongClick";
import { useListPosition } from "@/api/useListPosition";
import { useSignInHref } from "@/auth/returnTo";
import { useAuth } from "@/auth/useAuth";
import { BackToList } from "@/components/ListPlace";
import { contentWidth } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { PersonLinks } from "@/components/PersonLinks";
import { SongSearchAbove } from "@/components/SongSearchAbove";
import { ButtonLink } from "@/components/ButtonLink";
import { Fact, FactList } from "@/components/FactList";
import { GenreTag } from "@/components/GenreTag";
import { TextSizeControl } from "@/components/TextSizeControl";
import { actionLabel } from "@/components/buttonStyles";
import { Button, EmptyState, ErrorMessage, Sheet, Skeleton, Spinner } from "@/components/ui";
import { CREDIT_DISPLAY_LABELS, groupCredits, songPerformers } from "@/lib/credits";
import { cn } from "@/lib/cn";
import { songPreviewTitle } from "@/lib/searchMetadata";
import { songRefHref } from "@/lib/listContext";
import { canEditSong, hasRole, type Recording, type Song } from "@/lib/types";
import { BackButton } from "@/components/BackButton";
import { headerBarPadding } from "@/components/SearchHeader";
import { linkClasses, subtitleFace, titleFace } from "@/components/textStyles";
import { Link, useRouter } from "@/lib/navigation";
import { stickyBarClasses, useStickyBar } from "@/components/stickyBar";
import { RelatedSongs } from "@/components/RelatedSongs";
import { FirstRecordingBadge, RecordingNotes } from "@/components/RecordingDetails";
import { usePageLoaded, useWarmModule } from "@/lib/usePageLoaded";

const loadStats = () =>
  import("@/components/SongStatsSheet").then((m) => ({ default: m.SongStatsSheet }));
const loadRecordings = () =>
  import("@/components/RecordingsSheet").then((m) => ({ default: m.RecordingsSheet }));
const loadPlayer = () =>
  import("@/components/YouTubePlayer").then((m) => ({ default: m.YouTubePlayer }));
const SongStatsSheet = lazy(loadStats);
const RecordingsSheet = lazy(loadRecordings);
const YouTubePlayer = lazy(loadPlayer);
const ListSongNav = lazy(() => import("@/components/ListSongNav"));

const loadNoteEditor = () => import("@/components/NoteEditor");
const NoteEditor = lazy(loadNoteEditor);
const SongAdminActions = lazy(() => import("@/components/SongAdminActions"));
const AddToListSheet = lazy(() => import("@/components/AddToListSheet"));

export function SongDetailPage() {
  return (
    <div className="flex flex-col max-md:min-h-[calc(100dvh-var(--bottom-bar-clearance)-1rem)] md:@max-3xl/app:min-h-[calc(100dvh-2rem)] @3xl/app:min-h-0 @3xl/app:flex-1">
      <SongSearchAbove />
      <SongArticle />
    </div>
  );
}

export function SongNotFound() {
  const t = useMessages();

  return (
    <>
      <SongSearchAbove />
      <SongUnavailable>
        <EmptyState
          icon={<SixteenthNotes aria-hidden className="size-12" />}
          title={t.songNotFound}
          description={t.noSongAddress}
          action={<BrowseSongs />}
        />
      </SongUnavailable>
    </>
  );
}

function BrowseSongs() {
  const t = useMessages();

  return (
    <ButtonLink href="/" variant="secondary" size="sm">
      {t.browseSongs}
    </ButtonLink>
  );
}

function SongUnavailable({ children }: { children: ReactNode }) {
  const t = useMessages();

  return (
    <div
      className={cn(
        "mx-auto px-4 py-6 @3xl/app:mx-0 @3xl/app:max-w-none @3xl/app:px-3",
        "max-md:pt-[calc(--spacing(6)+env(safe-area-inset-top))]",
        contentWidth,
      )}
    >
      <PageTitle name={t.songUnavailable} />
      {children}
    </div>
  );
}

function SongArticle() {
  const t = useMessages();

  const { ref: id, position } = useListPosition();
  const router = useRouter();
  const signIn = useSignInHref();
  const { user, loading: sessionLoading } = useAuth();

  const {
    data: song,
    preview,
    isLoading,
    isPlaceholderData,
    error,
  } = useSong(id, { fromCachedCard: true });
  const fullSong = isPlaceholderData ? undefined : song;
  const heading = song ?? preview;

  const loaded = usePageLoaded();
  useWarmModule(loadNoteEditor, !sessionLoading && !!user?.email_verified_at);
  useWarmModule(loadStats, loaded && !!song);
  useWarmModule(loadRecordings, loaded && !!song && song.recordings.length > 1);
  useWarmModule(loadPlayer, loaded && !!song?.youtube_video_id);

  useRecordSongClick(id, !sessionLoading && Boolean(fullSong));

  const surface = useRef<HTMLElement>(null);
  const lyrics = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    lyrics.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [id]);

  const [listSheetOpen, setListSheetOpen] = useState(false);
  const [recordingsOpen, setRecordingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [sheetsFor, setSheetsFor] = useState(id);
  if (sheetsFor !== id) {
    setSheetsFor(id);
    setListSheetOpen(false);
    setRecordingsOpen(false);
    setStatsOpen(false);
    setVideoOpen(false);
  }
  if (videoOpen && song && !song.youtube_video_id) setVideoOpen(false);
  const canEdit = canEditSong(user, song);
  const { byId, ready } = usePersonalNotes();
  const personal = song && byId.get(song.id);
  const [editor, setEditor] = useState<{ owner: string; songId: string; initial: string } | null>(
    null,
  );
  if (editor && (editor.songId !== song?.id || editor.owner !== user?.id)) setEditor(null);
  function openNote() {
    if (!user) {
      router.push(signIn);
      return;
    }
    if (song) setEditor({ owner: user.id, songId: song.id, initial: personal?.body ?? "" });
  }

  if (!isLoading && !song) {
    return (
      <SongUnavailable>
        <ErrorMessage>{errorMessage(t, error, t.loadSongFailed)}</ErrorMessage>
        <div className="mt-4">
          <BrowseSongs />
        </div>
      </SongUnavailable>
    );
  }

  return (
    <article
      data-public-ready={fullSong ? "" : undefined}
      ref={surface}
      aria-busy={isLoading || isPlaceholderData}
      className={cn(
        "mx-auto flex w-full flex-1 flex-col @3xl/app:mx-0 @3xl/app:min-h-0 @3xl/app:max-w-none",
        "@3xl/app:@container/song",
        contentWidth,
      )}
    >
      <PageTitle name={song ? songPreviewTitle(song) : preview?.title} />
      <SongToolsBar>
        <div
          className={cn(
            "flex items-center gap-2 max-md:py-1 md:@max-3xl/app:py-4",
            headerBarPadding,
          )}
        >
          {position ? (
            <BackToList position={position} className="@3xl/app:hidden" />
          ) : (
            <BackButton className="@3xl/app:hidden" />
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1 @3xl/app:h-12">
            <TextSizeControl className="mr-2" />
            <Button variant="ghost" size="sm" disabled={!song} onClick={() => setStatsOpen(true)}>
              <ChartColumn aria-hidden className="size-4" />
              <span className={actionLabel}>{t.stats}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={sessionLoading}
              onClick={() => (user ? setListSheetOpen(true) : router.push(signIn))}
            >
              <ListPlus aria-hidden className="size-4" />
              <span className={actionLabel}>{t.addToList}</span>
            </Button>
            {canEdit && (
              <ButtonLink
                href={`${songRefHref(id ?? "")}/edit`}
                prefetch={false}
                variant="ghost"
                size="sm"
              >
                <Pencil aria-hidden className="size-4" />
                <span className={actionLabel}>{t.edit}</span>
              </ButtonLink>
            )}
            {hasRole(user?.role, "admin") && (
              <Suspense fallback={<span aria-hidden className="h-9 w-10" />}>
                <SongAdminActions key={id} song={song} />
              </Suspense>
            )}
          </div>
        </div>
      </SongToolsBar>
      <div
        ref={lyrics}
        className="flex flex-1 flex-col @3xl/app:min-h-0 @3xl/app:overflow-y-auto @3xl/app:overscroll-y-contain"
      >
        <div className={SONG_COLUMN}>
          <div>{heading ? <SongTitle song={heading} /> : <Skeleton className="h-11 w-2/3" />}</div>

          <SongDetails
            song={song}
            addNote={
              song && !personal ? (
                <AddNote disabled={sessionLoading || Boolean(user && !ready)} onClick={openNote} />
              ) : null
            }
            videoOpen={videoOpen}
            onToggleVideo={() => setVideoOpen((open) => !open)}
            onShowRecordings={() => setRecordingsOpen(true)}
          />

          <div>
            {personal && <NotePreview body={personal.body} onClick={openNote} />}
            {song && editor && (
              <Suspense fallback={<Spinner />}>
                <NoteEditor song={song} initial={editor.initial} onClose={() => setEditor(null)} />
              </Suspense>
            )}
            <section aria-label={t.lyrics}>
              {!fullSong ? (
                <Skeleton className="h-64 w-full" />
              ) : fullSong.lyrics?.trim() ? (
                <p
                  lang={fullSong.language}
                  className="lyrics-size font-lyrics leading-loose text-fg"
                >
                  <LyricsLines lyrics={fullSong.lyrics} />
                </p>
              ) : (
                <p className="text-sm italic text-fg-muted">{t.noLyrics}</p>
              )}
            </section>

            {song?.notes && <SongNotes notes={song.notes} />}
            {position && loaded && (
              <Suspense fallback={null}>
                <ListSongNav position={position} surface={surface} />
              </Suspense>
            )}
          </div>
          {fullSong?.related && <RelatedSongs songs={fullSong.related} />}
        </div>

        {user && id && (
          <Suspense
            fallback={
              listSheetOpen ? (
                <Sheet open onClose={() => setListSheetOpen(false)} title={t.addToList}>
                  <Spinner />
                </Sheet>
              ) : null
            }
          >
            <AddToListSheet
              songId={song?.id ?? id}
              open={listSheetOpen}
              onClose={() => setListSheetOpen(false)}
            />
          </Suspense>
        )}

        {song && statsOpen && (
          <Suspense fallback={<Spinner />}>
            <SongStatsSheet song={song} open onClose={() => setStatsOpen(false)} />
          </Suspense>
        )}

        {song && recordingsOpen && song.recordings.length > 1 && (
          <Suspense fallback={<Spinner />}>
            <RecordingsSheet
              recordings={song.recordings}
              language={song.language}
              open
              onClose={() => setRecordingsOpen(false)}
            />
          </Suspense>
        )}
      </div>
    </article>
  );
}

function SongToolsBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBar(ref, { phoneOnly: true });

  return (
    <div
      ref={ref}
      data-sticky-header="phone"
      className={cn(
        "@3xl/app:shrink-0 @3xl/app:border-b @3xl/app:border-line @3xl/app:pt-safe",
        "@3xl/app:min-h-[var(--sticky-header-height,0px)]",
        stickyBarClasses({ phoneOnly: true }),
      )}
    >
      {children}
    </div>
  );
}

const SONG_COLUMN = cn(
  "flex w-full grow shrink-0 flex-col p-4",
  "@2xl/song:mx-auto @2xl/song:max-w-168",
);

function SongTitle({
  song,
}: {
  song: Pick<Song, "language" | "title"> & Partial<Pick<Song, "alt_title">>;
}) {
  return (
    <header lang={song.language}>
      <h1 className={cn(titleFace, "text-4xl")}>{song.title}</h1>
      {song.alt_title && <p className={cn(subtitleFace, "text-xl")}>{song.alt_title}</p>}
    </header>
  );
}

function SongNotes({ notes }: { notes: string }) {
  const t = useMessages();

  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-10 font-lyrics">
      <h2 id={headingId} className="sr-only">
        {t.notes}
      </h2>
      <div aria-hidden className="mb-4 w-16 border-t border-line" />
      <p className="whitespace-pre-line text-sm italic leading-relaxed text-fg-muted">{notes}</p>
    </section>
  );
}

const GENRE_ROW = "mt-3 flex min-h-11 flex-wrap items-center gap-1.5";

function SongDetails({
  addNote,
  song,
  videoOpen,
  onToggleVideo,
  onShowRecordings,
}: {
  addNote: ReactElement | null;
  song: Song | undefined;
  videoOpen: boolean;
  onToggleVideo: () => void;
  onShowRecordings: () => void;
}) {
  const t = useMessages();

  const playerId = useId();
  const videoId = song?.youtube_video_id;

  if (song && !hasDetails(song)) return addNote ? <div className="my-2">{addNote}</div> : null;

  return (
    <aside aria-label={t.songDetails} className="mt-3 mb-6 border-y border-line py-3">
      {song ? (
        <>
          <SongFacts song={song} onShowRecordings={onShowRecordings} />
          {(song.genres.length > 0 || videoId || addNote) && (
            <div className={GENRE_ROW}>
              {song.genres.map((genre) => (
                <GenreTag key={genre.id} genre={genre} linked />
              ))}
              {addNote && <div className="ml-auto">{addNote}</div>}
              {videoId && (
                <Button
                  variant="secondary"
                  onClick={onToggleVideo}
                  aria-expanded={videoOpen}
                  aria-controls={videoOpen ? playerId : undefined}
                  className={addNote ? undefined : "ml-auto"}
                >
                  {videoOpen ? (
                    <X aria-hidden className="size-4" />
                  ) : (
                    <Play aria-hidden className="size-4" />
                  )}
                  {videoOpen ? t.hideVideo : t.watch}
                </Button>
              )}
            </div>
          )}
          {videoId && videoOpen && (
            <div id={playerId} className="mt-3">
              <Suspense
                fallback={
                  <div className="aspect-video">
                    <Spinner />
                  </div>
                }
              >
                <YouTubePlayer videoId={videoId} title={song.title} />
              </Suspense>
            </div>
          )}
        </>
      ) : (
        <>
          <Skeleton className="h-5 w-2/3" />
          <div className={GENRE_ROW}>
            <Skeleton className="h-6 w-20" />
          </div>
        </>
      )}
    </aside>
  );
}

function hasDetails(song: Song): boolean {
  const only = song.recordings.length === 1 ? song.recordings[0] : undefined;
  return (
    songPerformers(song).length > 0 ||
    groupCredits(song.credits).length > 0 ||
    Boolean(song.release_year) ||
    song.genres.length > 0 ||
    Boolean(song.youtube_video_id) ||
    song.recordings.length > 1 ||
    Boolean(only && (only.label || only.is_first || only.notes))
  );
}

function SongFacts({ song, onShowRecordings }: { song: Song; onShowRecordings: () => void }) {
  const t = useMessages();

  const creditsByRole = groupCredits(song.credits);

  const performers = songPerformers(song);
  const year = song.release_year;
  const onlyRecording = song.recordings.length === 1 ? song.recordings[0] : undefined;
  const markOnPerformers = Boolean(onlyRecording?.is_first && performers.length > 0);

  return (
    <div>
      <FactList layout="inline" className="text-sm">
        {performers.length > 0 && (
          <Fact label={t.performedBy}>
            <span lang={song.language}>
              <PersonLinks people={performers} />
            </span>
            {markOnPerformers && (
              <span className="ml-2 inline-block">
                <FirstRecordingBadge />
              </span>
            )}
          </Fact>
        )}
        {creditsByRole.map(([role, names]) => (
          <Fact key={role} label={t[CREDIT_DISPLAY_LABELS[role]]}>
            <span lang={song.language}>
              <PersonLinks people={names} />
            </span>
          </Fact>
        ))}
        {year && (
          <Fact label={t.year}>
            <Link href={`/years/${year}`} prefetch={false} className={linkClasses("muted")}>
              {year}
            </Link>
          </Fact>
        )}
      </FactList>

      {onlyRecording ? (
        <div lang={song.language}>
          <OnlyRecording recording={onlyRecording} markShown={markOnPerformers} />
        </div>
      ) : (
        song.recordings.length > 0 && (
          <button
            type="button"
            onClick={onShowRecordings}
            className={linkClasses("accent", "mt-2 text-sm")}
          >
            {t.showRecordings(song.recordings.length)}
          </button>
        )
      )}
    </div>
  );
}

function OnlyRecording({ recording, markShown }: { recording: Recording; markShown: boolean }) {
  const mark = recording.is_first && !markShown;
  if (!recording.label && !mark && !recording.notes) return null;

  return (
    <div className="mt-2">
      {(recording.label || mark) && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
          {recording.label}
          {mark && <FirstRecordingBadge />}
        </p>
      )}
      {recording.notes && <RecordingNotes notes={recording.notes} />}
    </div>
  );
}

const LyricsLines = memo(function LyricsLines({ lyrics }: { lyrics: string }) {
  return lyrics
    .trim()
    .split(/\r?\n/)
    .map((line, index) => (
      <span key={index} className="block pl-[1em] -indent-[1em]">
        {line.trim() ? line : <br />}
      </span>
    ));
});
