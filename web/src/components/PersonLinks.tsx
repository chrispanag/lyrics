import { personPageHref } from "@/lib/browse";
import { Link } from "@/lib/navigation";

/**
 * A comma-separated run of people, each linked to their artist page.
 *
 * Shared so the destination is built in one place: a link with the wrong
 * parameter still answers, with the unfiltered catalog.
 *
 * The prop is structural so both a `Credit` and a `RecordingPerformer` fit.
 */
export function PersonLinks({
  people,
  onNavigate,
}: {
  people: { person_id: string; person_slug?: string; name: string }[];
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <>
      {people.map((person, index) => (
        <span key={person.person_id}>
          {index > 0 && ", "}
          <Link
            prefetch={false}
            href={personPageHref(person.person_id, person.person_slug)}
            // Lets a modal close itself, since the navigation happens beneath it.
            onClick={onNavigate}
            className="hover:text-fg-accent hover:underline"
          >
            {person.name}
          </Link>
        </span>
      ))}
    </>
  );
}
