"use client";

import { FileText, Pencil } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@/lib/navigation";
import { apiFetch, errorMessage } from "@/api/client";
import { keys, useGenreDescription } from "@/api/hooks";
import { useAuth } from "@/auth/useAuth";
import { Button, ErrorMessage, Field, Input, Sheet, Spinner, Textarea } from "@/components/ui";
import { artistPhoto } from "@/lib/artist";
import { PhotoCrop } from "@/components/PhotoCrop";
import { MAX_SOURCE_MB } from "@/lib/image";
import { hasRole, type Person, type Genre } from "@/lib/types";

type Target =
  | { person: Person; genre?: never; compact?: never }
  | { genre: Genre; person?: never; compact?: boolean };

export function CatalogEditor(target: Target) {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  if (loading || !hasRole(user?.role, "admin")) return null;
  const { person, genre, compact } = target;
  const label = person ? "Edit profile" : "Edit description";
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className={compact ? "" : "my-2"}
        aria-label={compact ? `Edit description for ${genre.name}` : label}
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

function EditorSheet({ target, close }: { target: Target; close: () => void }) {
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
      setError(`Choose a readable photo up to ${MAX_SOURCE_MB} MB.`);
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
      setError(errorMessage(caught, "Changes could not be saved."));
      setBusy(false);
    }
  }

  const editor = (
    <Sheet
      open
      title={`Edit ${person?.name ?? genre?.name}`}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {genre && description.data === undefined ? (
        description.isError ? (
          <>
            <ErrorMessage>Could not load the description.</ErrorMessage>
            <Button onClick={() => void description.refetch()}>Try again</Button>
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
                      alt="Profile preview"
                      className="size-16 rounded-full grayscale"
                      src={preview}
                    />
                  )}
                  <Field label="Profile photo" htmlFor="artist-photo">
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
                    Adjust photo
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
                    Remove photo
                  </Button>
                )}
                <Field label="Bio" htmlFor="artist-bio">
                  <Textarea
                    id="artist-bio"
                    name="bio"
                    rows={5}
                    maxLength={10000}
                    defaultValue={person.bio}
                  />
                </Field>
                <Field label="Nicknames" htmlFor="artist-names" hint="One nickname per line.">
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
                      label={field === "birth_date" ? "Date of birth" : "Date of death"}
                      htmlFor={field}
                    >
                      <Input
                        id={field}
                        name={field}
                        defaultValue={person[field]}
                        placeholder="YYYY-MM-DD"
                        maxLength={10}
                        aria-describedby="date-format"
                      />
                    </Field>
                  ))}
                </div>
                <p id="date-format" className="text-sm text-fg-muted">
                  Use YYYY, YYYY-MM or YYYY-MM-DD. Leave unknown dates blank.
                </p>
              </>
            ) : (
              <Field label="Description" htmlFor="genre-description">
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
            Save changes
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
            setError(`Choose a readable photo up to ${MAX_SOURCE_MB} MB.`);
          }}
        />
      )}
    </>
  );
}
