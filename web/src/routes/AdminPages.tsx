"use client";

import { CatalogEditor } from "@/components/CatalogEditor";

import type { Messages } from "@/i18n/messages";
import { useMessages } from "@/i18n/client";
import { useState, type ReactNode, type SubmitEvent } from "react";
import { Pencil, Plus, Tags, Trash } from "lucide-react";

import { errorDetails, errorMessage } from "@/api/client";
import { useCreateGenre, useDeleteGenre, useUpdateGenre } from "@/api/catalogMutations";
import { useGenres } from "@/api/hooks";
import { useSetUserRole, useUsers } from "@/api/userHooks";
import { Avatar } from "@/components/Avatar";
import { actionLabel, segmentClasses, segmentedTrack } from "@/components/buttonStyles";
import { cardChrome } from "@/components/cardStyles";
import { PageHeader } from "@/components/PageHeader";
import { PageTitle } from "@/components/PageTitle";
import { Page } from "@/components/Page";
import {
  Button,
  ConfirmSheet,
  EmptyState,
  ErrorMessage,
  Field,
  Input,
  Select,
  Sheet,
  Skeletons,
  Tally,
} from "@/components/ui";
import { ADMIN_TABS } from "@/routes/adminTabs";
import { cn } from "@/lib/cn";
import { NavLink, pathMatches, usePathname } from "@/lib/navigation";
import { useDebounced } from "@/lib/useDebounced";
import { ROLES, type Genre } from "@/lib/types";

const ROLE_DESCRIPTIONS = {
  user: "userAccess",
  contributor: "contributorAccess",
  admin: "adminAccess",
} as const;

const adminRowChrome = cn(cardChrome, "flex gap-3 bg-surface p-4");

const userRowChrome = cn(adminRowChrome, "flex-col sm:flex-row sm:items-center sm:justify-between");

const genreRowChrome = cn(adminRowChrome, "items-center justify-between");

function RowSkeletons() {
  return <Skeletons count={5} className="h-16 w-full" stackClassName="space-y-2" />;
}

export function AdminConsole({ children }: { children: ReactNode }) {
  const t = useMessages();

  const pathname = usePathname();
  const current = ADMIN_TABS.find((tab) => pathMatches(pathname, tab.to));

  return (
    <Page width="content">
      <PageTitle name={current ? `${t.admin} · ${t[current.label]}` : t.admin} />
      <PageHeader title={current ? t[current.label] : t.admin} />

      <nav aria-label={t.admin} className={cn(segmentedTrack, "my-5 sm:w-fit")}>
        {ADMIN_TABS.map((tab) => (
          <NavLink
            key={tab.to}
            href={tab.to}
            className={({ isActive }) => segmentClasses(isActive, "flex-1 px-5")}
          >
            {t[tab.label]}
          </NavLink>
        ))}
      </nav>

      {children}
    </Page>
  );
}

function userTally(t: Messages, shown: number, total: number): string {
  return shown < total ? t.position(shown, t.userCount(total)) : t.userCount(total);
}

export function AdminUsersPage() {
  const t = useMessages();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [error, setError] = useState("");

  const debouncedSearch = useDebounced(search, 250);
  const {
    data,
    isLoading,
    isError,
    error: fetchError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useUsers(debouncedSearch, roleFilter);
  const setRole = useSetUserRole();

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          placeholder={t.searchByUser}
          aria-label={t.searchUsers}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="sm:flex-1"
        />
        <Select
          aria-label={t.filterRole}
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value)}
          className="w-full sm:w-44"
        >
          <option value="">{t.allRoles}</option>
          {ROLES.map((role) => (
            <option key={role} value={role} className="capitalize">
              {t.roles[role]}
            </option>
          ))}
        </Select>
      </div>

      {!isError && (
        <Tally className="mb-3">
          {isLoading ? t.searching : data?.total ? userTally(t, data.users.length, data.total) : ""}
        </Tally>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {isError && <ErrorMessage>{errorMessage(t, fetchError, t.usersFailed)}</ErrorMessage>}

      {isLoading && <RowSkeletons />}

      <ul className="space-y-2">
        {data?.users.map((row) => (
          <li key={row.id} className={userRowChrome}>
            <div className="flex min-w-0 items-center gap-3">
              <Avatar user={row} size="md" />
              <div className="min-w-0">
                <p className="truncate font-medium">{row.display_name ?? row.email}</p>
                {row.display_name && <p className="truncate text-sm text-fg-muted">{row.email}</p>}
                <p className="mt-0.5 text-xs text-fg-muted">{t[ROLE_DESCRIPTIONS[row.role]]}</p>
              </div>
            </div>

            <Select
              aria-label={t.roleFor(row.email)}
              value={row.role}
              disabled={setRole.isPending}
              onChange={(event) => {
                setError("");
                setRole.mutate(
                  { id: row.id, role: event.target.value },
                  {
                    onError: (caught) => setError(errorMessage(t, caught, t.roleFailed)),
                  },
                );
              }}
              className="w-full shrink-0 capitalize sm:w-44"
            >
              {ROLES.map((role) => (
                <option key={role} value={role} className="capitalize">
                  {t.roles[role]}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>

      {hasNextPage && (
        <Button
          type="button"
          className="mt-4 w-full"
          variant="secondary"
          loading={isFetchingNextPage}
          disabled={setRole.isPending || search !== debouncedSearch}
          onClick={() => void fetchNextPage()}
        >
          {t.moreUsers}
        </Button>
      )}
      {!isLoading && !isError && data?.users.length === 0 && (
        <p className="py-10 text-center text-sm text-fg-muted">{t.noUsers}</p>
      )}
    </>
  );
}

type GenreSheet =
  { kind: "create" } | { kind: "rename"; genre: Genre } | { kind: "delete"; genre: Genre };

const nameForms = (t: Messages) => ({
  create: {
    title: t.newGenre,
    submit: t.addGenre,
    hint: t.genreUrl,
    placeholder: "Ρεμπέτικο",
  },
  rename: {
    title: t.renameGenre,
    submit: t.saveName,
    hint: t.keepSlug,
    placeholder: undefined,
  },
});

interface Failure {
  message: string;
  field: string;
}

export function AdminGenresPage() {
  const t = useMessages();

  const { data, isLoading, isError, error: fetchError } = useGenres();
  const createGenre = useCreateGenre();
  const updateGenre = useUpdateGenre();
  const deleteGenre = useDeleteGenre();

  const [sheet, setSheet] = useState<GenreSheet | null>(null);
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);

  const openSheet = (next: GenreSheet) => {
    setFailure(null);
    setName(next.kind === "rename" ? next.genre.name : "");
    setSheet(next);
  };

  const attempt = async (write: () => Promise<unknown>, fallback: string) => {
    setFailure(null);
    try {
      await write();
      setSheet(null);
    } catch (caught) {
      setFailure({
        message: errorMessage(t, caught, fallback),
        field: errorDetails(t, caught).name ?? "",
      });
    }
  };

  const onSubmitName = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sheet?.kind === "create") {
      void attempt(() => createGenre.mutateAsync(name.trim()), t.createGenreFailed);
    } else if (sheet?.kind === "rename") {
      const { genre } = sheet;
      void attempt(
        () => updateGenre.mutateAsync({ id: genre.id, name: name.trim() }),
        t.renameGenreFailed,
      );
    }
  };

  const closeSheet = () => setSheet(null);
  const genres = data?.data ?? [];
  const nameForm = sheet && sheet.kind !== "delete" ? nameForms(t)[sheet.kind] : null;

  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <Tally>{genres.length > 0 && t.genreCount(genres.length)}</Tally>
        <Button size="sm" className="ml-auto" onClick={() => openSheet({ kind: "create" })}>
          <Plus aria-hidden className="size-4" />
          {t.newGenre}
        </Button>
      </div>

      {isError && <ErrorMessage>{errorMessage(t, fetchError, t.genresFailed)}</ErrorMessage>}

      {isLoading && <RowSkeletons />}

      {!isLoading && !isError && genres.length === 0 && (
        <EmptyState
          icon={<Tags className="size-12" />}
          title={t.noGenresYet}
          description={t.addGenreHint}
        />
      )}

      <ul className="space-y-2">
        {genres.map((genre) => (
          <li key={genre.id} className={genreRowChrome}>
            <div className="min-w-0">
              <p className="truncate font-medium">{genre.name}</p>
              <p className="mt-0.5 text-xs text-fg-muted">
                {t.songCount(genre.song_count ?? 0)} · {genre.slug}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <CatalogEditor genre={genre} compact />
              <Button
                variant="ghost"
                size="sm"
                aria-label={t.renameItem(genre.name)}
                onClick={() => openSheet({ kind: "rename", genre })}
              >
                <Pencil aria-hidden className="size-4" />
                <span className={actionLabel}>{t.rename}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t.deleteItem(genre.name)}
                onClick={() => openSheet({ kind: "delete", genre })}
              >
                <Trash aria-hidden className="size-4 text-fg-danger" />
                <span className={actionLabel}>{t.delete}</span>
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {nameForm && (
        <Sheet open onClose={closeSheet} title={nameForm.title}>
          <form onSubmit={onSubmitName} className="space-y-4">
            {failure && <ErrorMessage>{failure.message}</ErrorMessage>}
            <Field label={t.name} htmlFor="genre-name" error={failure?.field} hint={nameForm.hint}>
              <Input
                id="genre-name"
                required
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={nameForm.placeholder}
              />
            </Field>
            <Button
              type="submit"
              className="w-full"
              loading={sheet?.kind === "rename" ? updateGenre.isPending : createGenre.isPending}
            >
              {nameForm.submit}
            </Button>
          </form>
        </Sheet>
      )}

      {sheet?.kind === "delete" && (
        <ConfirmSheet
          open
          onClose={closeSheet}
          title={t.deleteGenre}
          pending={deleteGenre.isPending}
          error={failure?.message}
          onConfirm={() =>
            void attempt(() => deleteGenre.mutateAsync(sheet.genre.id), t.deleteGenreFailed)
          }
        >
          {t.removeGenre(sheet.genre.name, t.songCount(sheet.genre.song_count ?? 0))}
        </ConfirmSheet>
      )}
    </>
  );
}
