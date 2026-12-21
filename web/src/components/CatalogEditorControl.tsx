import { useMessages } from "@/i18n/client";
import { FileText, Pencil } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@/lib/navigation";
import { apiFetch, errorMessage } from "@/api/client";
import { keys, useGenreDescription } from "@/api/hooks";
import { Button, ErrorMessage, Field, Input, Sheet, Spinner, Textarea } from "@/components/ui";
import { artistPhoto } from "@/lib/artist";
import { PhotoCrop } from "@/components/PhotoCrop";
import { MAX_SOURCE_MB } from "@/lib/image";
import type { Person } from "@/lib/types";
import type { CatalogEditorTarget } from "./CatalogEditor";

export default function CatalogEditorControl(target: CatalogEditorTarget) {
  const t = useMessages();
  const [open, setOpen] = useState(false);
  const { person, genre, compact } = target;
  const label = person ? t.editProfile : t.editDescription;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className={compact ? "" : "my-2"}
        aria-label={compact ? t.editGenre(genre.name) : label}
        title={label}
        onClick={() => setOpen(true)}
      >
        {compact ? (
          <FileText aria-hidden className="size-4" />
        ) : (
          <>
            <Pencil aria-hidden className="size-4" />
            {label}
          </>
        )}
      </Button>
      {open && <EditorSheet target={target} close={() => setOpen(false)} />}
    </>
  );
}

function EditorSheet({ target, close }: { target: CatalogEditorTarget; close: () => void }) {
  const t = useMessages();
  const { person, genre } = target;
  const description = useGenreDescription(genre?.id);
  const client = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [source, setSource] = useState<Blob | string>();
  const [preparing, setPreparing] = useState(false);
  const preview = photo ?? (person?.photo_updated_at ? artistPhoto(person) : undefined);

  async function prepare(jpeg: Blob) {
    setSource(undefined);
    setPreparing(true);
    setError("");
    try {
      const reader = new FileReader();
      const url = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(jpeg);
      });
      setPhoto(url);
    } catch {
      setError(t.choosePhoto(MAX_SOURCE_MB));
    } finally {
      setPreparing(false);
    }
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (person) {
        const updated = await apiFetch<Person>(`/api/v1/people/${person.id}/profile`, {
          method: "PUT",
          body: {
            bio: data.get("bio"),
            nicknames: String(data.get("nicknames"))
              .split("\n")
              .map((name) => name.trim())
              .filter(Boolean),
            birth_date: String(data.get("birth_date")).trim(),
            death_date: String(data.get("death_date")).trim(),
            photo: photo?.slice(photo.indexOf(",") + 1),
          },
        });
        client.setQueryData(keys.person(person.id), updated);
        if (person.nicknames?.join("\n") !== updated.nicknames?.join("\n")) {
          // A new alias can turn a cached empty search into a match.
          await Promise.all([
            client.invalidateQueries({ queryKey: ["people"] }),
            client.invalidateQueries({
              queryKey: ["songs"],
              predicate: ({ queryKey }) => {
                const filters = queryKey.at(-1);
                return !!filters && typeof filters === "object" && "q" in filters && !!filters.q;
              },
            }),
          ]);
        }
        router.refresh();
      } else {
        await apiFetch<void>(`/api/v1/genres/${genre.id}/description`, {
          method: "PUT",
          body: { description: data.get("description") },
        });
        await client.invalidateQueries({ queryKey: keys.genreDescription(genre.id) });
        router.refresh();
      }
      close();
    } catch (caught) {
      setError(errorMessage(t, caught, t.changesFailed));
      setBusy(false);
    }
  }

  const editor = (
    <Sheet
      open
      title={t.editRecord(person?.name ?? genre?.name ?? "")}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {genre && description.data === undefined ? (
        description.isError ? (
          <>
            <ErrorMessage>{t.loadDescriptionFailed}</ErrorMessage>
            <Button onClick={() => void description.refetch()}>{t.tryAgain}</Button>
          </>
        ) : (
          <Spinner />
        )
      ) : (
        <form onSubmit={save} className="space-y-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            {person ? (
              <>
                <div className="flex items-center gap-3">
                  {preview && (
                    <img
                      alt={t.profilePreview}
                      className="size-16 rounded-full grayscale"
                      src={preview}
                    />
                  )}
                  <Field label={t.profilePhoto} htmlFor="artist-photo">
                    <input
                      type="file"
                      id="artist-photo"
                      accept="image/*"
                      disabled={preparing}
                      className="w-full text-sm file:mr-2 file:cursor-pointer file:font-semibold file:text-fg-accent"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) setSource(file);
                      }}
                    />
                  </Field>
                </div>
                {preview && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={preparing}
                    onClick={() => setSource(preview)}
                  >
                    {t.adjustPhoto}
                  </Button>
                )}
                {preview && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={preparing}
                    onClick={() => setPhoto("")}
                  >
                    {t.removePhoto}
                  </Button>
                )}
                <Field label={t.bio} htmlFor="artist-bio">
                  <Textarea
                    id="artist-bio"
                    name="bio"
                    rows={5}
                    maxLength={10000}
                    defaultValue={person.bio}
                  />
                </Field>
                <Field label={t.nicknames} htmlFor="artist-names" hint={t.nicknamesHint}>
                  <Textarea
                    id="artist-names"
                    name="nicknames"
                    rows={2}
                    defaultValue={person.nicknames?.join("\n")}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["birth_date", "death_date"] as const).map((field) => (
                    <Field
                      key={field}
                      label={field === "birth_date" ? t.birthDate : t.deathDate}
                      htmlFor={field}
                    >
                      <Input
                        id={field}
                        name={field}
                        defaultValue={person[field]}
                        placeholder={t.dateFormat}
                        maxLength={10}
                        aria-describedby="date-format"
                      />
                    </Field>
                  ))}
                </div>
                <p id="date-format" className="text-sm text-fg-muted">
                  {t.dateHint}
                </p>
              </>
            ) : (
              <Field label={t.description} htmlFor="genre-description">
                <Textarea
                  id="genre-description"
                  name="description"
                  rows={6}
                  maxLength={10000}
                  defaultValue={description.data}
                />
              </Field>
            )}
          </fieldset>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button type="submit" className="w-full" loading={busy || preparing}>
            {t.saveChanges}
          </Button>
        </form>
      )}
    </Sheet>
  );

  return (
    <>
      {editor}
      {source && (
        <PhotoCrop
          source={source}
          onApply={prepare}
          onCancel={() => setSource(undefined)}
          onError={() => {
            setSource(undefined);
            setError(t.choosePhoto(MAX_SOURCE_MB));
          }}
        />
      )}
    </>
  );
}
