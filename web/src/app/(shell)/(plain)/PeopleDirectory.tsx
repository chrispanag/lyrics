import { notFound } from "next/navigation";
import { apiFetch, guestRead, toQuery } from "@/api/client";
import { searchFrom, type NextSearchParams } from "@/lib/listContext";
import { guestPages } from "@/api/guestPages";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle, titleFace } from "@/components/textStyles";
import { catalogPageHref, catalogPageNumber, personPageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { directories, type Directory } from "@/lib/directories";
import { requestMessages } from "@/i18n/server";
import { OG_BASE } from "@/lib/site";
import type { ListResponse, Person } from "@/lib/types";

const size = 100;
export type DirectoryProps = { searchParams: Promise<NextSearchParams> };

export async function pageNumber(props?: DirectoryProps) {
  const page = catalogPageNumber(searchFrom((await props?.searchParams) ?? {}));
  if (!page || !Number.isSafeInteger(page * size)) notFound();
  return page;
}

export async function directoryMetadata({ title, href }: Directory, props?: DirectoryProps) {
  const page = await pageNumber(props);
  const url = catalogPageHref(href, page);
  const t = await requestMessages();
  const { title: previewTitle, description } = t.directories[title];
  return {
    description,
    alternates: { canonical: url },
    openGraph: {
      ...OG_BASE,
      locale: t.locale === "el" ? "el_GR" : "en_US",
      title: previewTitle,
      description,
      type: "website",
      url,
    },
  };
}

const alphabet = new Intl.Collator("el", { sensitivity: "base" });

/** Group Ά with Α and É with E, even when the accent is a separate character. */
function initial(name: string) {
  return name.normalize("NFD").match(/\p{L}/u)?.[0].toLocaleUpperCase("el") ?? "#";
}

type Group = { letter: string; count: number };

async function readDirectory(role: string, offset: number) {
  const path = "/api/v1/people";
  const result = await apiFetch<ListResponse<Person> & { letters?: Group[] }>(
    path + toQuery({ role, directory: 1, limit: size, offset }),
    guestRead(),
  );
  if (result.letters)
    return { people: result.data, letters: result.letters, total: result.meta.total };

  // During a rolling upgrade the old API ignores directory and includes
  // uncredited people. Group before slicing so page boundaries stay valid.
  const all =
    result.meta.total > result.data.length || offset
      ? await guestPages<Person>(path, { role })
      : result.data;
  const groups = new Map<string, Person[]>();
  for (const person of all.sort((a, b) => alphabet.compare(a.name, b.name))) {
    if (!person.song_count) continue;
    const letter = initial(person.name);
    const group = groups.get(letter) ?? [];
    group.push(person);
    groups.set(letter, group);
  }
  const keys = [...groups.keys()].sort(alphabet.compare);
  const ordered = keys.flatMap((key) => groups.get(key) ?? []);
  return {
    people: ordered.slice(offset, offset + size),
    letters: keys.map((letter) => ({ letter, count: groups.get(letter)?.length ?? 0 })),
    total: ordered.length,
  };
}

export async function renderDirectory({ title, role, href }: Directory, props?: DirectoryProps) {
  const page = await pageNumber(props);
  const offset = (page - 1) * size;
  const t = await requestMessages();
  const previewTitle = t.directories[title].title;
  const { people, letters, total } = await readDirectory(role, offset);
  if (page > 1 && offset >= total) notFound();
  // Group by the server's counts, including a letter split across pages.
  let start = 0;
  const groups = letters.map(({ letter, count }) => {
    const first = start;
    start += count;
    const target = Math.floor(first / size) + 1;
    const prefix = target === page ? "" : catalogPageHref(href, target);
    return {
      letter,
      link: `${prefix}#letter-${letter}`,
      rows: people.slice(Math.max(first - offset, 0), Math.max(start - offset, 0)),
    };
  });

  return (
    <Page width="content">
      <PageTitle name={previewTitle} />
      <a className={linkClasses("muted", "text-sm")} href="/catalog">
        {t.backToCatalog}
      </a>
      <header className="mt-5 flex flex-wrap items-baseline gap-x-3">
        <h1 className={pageTitle}>{t[title]}</h1>
        <span className="text-sm text-fg-muted tabular-nums">{t.artistCount(total)}</span>
      </header>
      <nav
        aria-label={t.peopleDirectories}
        className="mt-5 flex flex-wrap gap-1 border-b border-line pb-3"
      >
        {directories.map((item) => (
          <a
            key={item.href}
            href={item.href}
            aria-current={item.role === role ? "page" : undefined}
            className={cn(
              "rounded-control px-2.5 py-2 text-sm font-medium",
              item.role === role
                ? "bg-accent-subtle text-fg-accent-subtle"
                : "text-fg-muted hover:bg-subtle hover:text-fg",
            )}
          >
            {item.role ? t[item.title] : t.all}
          </a>
        ))}
      </nav>
      {letters.length === 0 ? (
        <p className="mt-6">
          {role ? t.noPeople(t[title].toLocaleLowerCase(t.locale)) : t.noCredits}
        </p>
      ) : (
        <nav id="alphabet" aria-label={t.jumpLetter} className="mt-5 flex flex-wrap gap-1">
          {groups.map(({ letter, link }) => (
            <a
              key={letter}
              href={link}
              className="grid size-10 place-items-center rounded-full bg-subtle font-medium hover:bg-accent-subtle"
            >
              {letter}
            </a>
          ))}
        </nav>
      )}
      {groups
        .filter(({ rows }) => rows.length)
        .map(({ letter, rows }) => (
          <section key={letter} id={`letter-${letter}`} className="mt-7 scroll-mt-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className={cn(titleFace, "text-2xl")}>{letter}</h2>
              <a className={linkClasses("quiet", "text-sm py-1")} href="#alphabet">
                {t.backToLetters}
              </a>
            </div>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {rows.map((person) => (
                <li key={person.id}>
                  <a
                    className="flex items-baseline justify-between gap-3 py-3 hover:text-fg-accent hover:underline"
                    href={personPageHref(person.id, person.slug)}
                  >
                    <span className="min-w-0 break-words">{person.name}</span>
                    <span className="shrink-0 text-sm text-fg-muted">
                      {t.songCount(person.role_song_count ?? person.song_count ?? 0)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {total > size && (
        <nav
          aria-label={t.peopleDirectories}
          className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          {page > 1 && (
            <a rel="prev" className={linkClasses()} href={catalogPageHref(href, page - 1)}>
              {t.previousPage}
            </a>
          )}
          <span>{t.pageOf(page, Math.ceil(total / size))}</span>
          {offset + size < total && (
            <a rel="next" className={linkClasses()} href={catalogPageHref(href, page + 1)}>
              {t.nextPage}
            </a>
          )}
        </nav>
      )}
    </Page>
  );
}
