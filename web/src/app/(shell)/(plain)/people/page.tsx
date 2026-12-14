import { guestPages } from "@/api/guestPages";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageSubtitle, pageTitle, titleFace } from "@/components/textStyles";
import { personPageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { directories } from "@/lib/directories";
import { songCount } from "@/lib/format";
import { OG_BASE } from "@/lib/site";
import type { Person } from "@/lib/types";

type Props = { searchParams: Promise<{ role?: string | string[] }> };

async function directory({ searchParams }: Props) {
  const { role } = await searchParams;
  return directories.find((entry) => entry.role === role) ?? directories[0];
}

export async function generateMetadata(props: Props) {
  const { previewTitle, description, href } = await directory(props);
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

export default async function PeoplePage(props: Props) {
  const { title, role, previewTitle } = await directory(props);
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
  const letters = [...groups.keys()].sort(alphabet.compare);

  return (
    <Page width="content">
      <PageTitle name={previewTitle} />
      <a className={linkClasses("muted", "text-sm")} href="/catalog">
        Back to catalog
      </a>
      <h1 className={cn(pageTitle, "mt-4")}>{title}</h1>
      {!role && <p className={pageSubtitle}>Performers, composers and lyricists</p>}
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
                    {songCount(person.song_count ?? 0)}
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
