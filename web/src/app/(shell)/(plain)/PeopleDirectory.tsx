import { guestPages } from "@/api/guestPages";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle, titleFace } from "@/components/textStyles";
import { personPageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { directories, type Directory } from "@/lib/directories";
import { songCount } from "@/lib/format";
import { OG_BASE } from "@/lib/site";
import type { Person } from "@/lib/types";

export function directoryMetadata({ previewTitle, description, href }: Directory) {
  return {
    description,
    alternates: { canonical: href },
    openGraph: {
      ...OG_BASE,
      locale: "el_GR",
      title: previewTitle,
      description,
      type: "website",
      url: href,
    },
  };
}

const alphabet = new Intl.Collator("el", { sensitivity: "base" });

/** Group Ά with Α and É with E, even when the accent is a separate character. */
function initial(name: string) {
  return name.normalize("NFD").match(/\p{L}/u)?.[0].toLocaleUpperCase("el") ?? "#";
}

export async function renderDirectory({ title, role, previewTitle }: Directory) {
  // Let a failed read reach the error boundary. A partial directory should
  // never masquerade as a successful response.
  const people = await guestPages<Person>("/api/v1/people", { role });
  const groups = new Map<string, Person[]>();
  for (const person of people.sort((a, b) => alphabet.compare(a.name, b.name))) {
    if (!person.song_count) continue;
    const letter = initial(person.name);
    const group = groups.get(letter);
    if (group) group.push(person);
    else groups.set(letter, [person]);
  }
  const total = [...groups.values()].reduce((sum, group) => sum + group.length, 0);
  const letters = [...groups.keys()].sort(alphabet.compare);

  return (
    <Page width="content">
      <PageTitle name={previewTitle} />
      <a className={linkClasses("muted", "text-sm")} href="/catalog">
        Back to catalog
      </a>
      <header className="mt-5 flex flex-wrap items-baseline gap-x-3">
        <h1 className={pageTitle}>{title}</h1>
        <span className="text-sm text-fg-muted tabular-nums">
          {total} {total === 1 ? "person" : "people"}
        </span>
      </header>
      <nav
        aria-label="People directories"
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
            {item.role ? item.title : "All"}
          </a>
        ))}
      </nav>
      {letters.length === 0 ? (
        <p className="mt-6">
          {role ? `No ${title.toLowerCase()} yet.` : "No songs have credits yet."}
        </p>
      ) : (
        <nav id="alphabet" aria-label="Jump to a letter" className="mt-5 flex flex-wrap gap-1">
          {letters.map((letter) => (
            <a
              key={letter}
              href={`#letter-${letter}`}
              className="grid size-10 place-items-center rounded-full bg-subtle font-medium hover:bg-accent-subtle"
            >
              {letter}
            </a>
          ))}
        </nav>
      )}
      {letters.map((letter) => (
        <section key={letter} id={`letter-${letter}`} className="mt-7 scroll-mt-4">
          <div className="flex items-center justify-between border-b border-line pb-2">
            <h2 className={cn(titleFace, "text-2xl")}>{letter}</h2>
            <a className={linkClasses("quiet", "text-sm py-1")} href="#alphabet">
              Back to letters
            </a>
          </div>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {groups.get(letter)?.map((person) => (
              <li key={person.id}>
                <a
                  className="flex items-baseline justify-between gap-3 py-3 hover:text-fg-accent hover:underline"
                  href={personPageHref(person.id, person.slug)}
                >
                  <span className="min-w-0 break-words">{person.name}</span>
                  <span className="shrink-0 text-sm text-fg-muted">
                    {songCount(person.role_song_count ?? person.song_count ?? 0)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}
