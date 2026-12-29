import { personPageHref } from "@/lib/browse";
import { Link } from "@/lib/navigation";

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
