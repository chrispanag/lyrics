"use client";

import { useFeedback } from "@/i18n/useFeedback";
import { messages, type Messages } from "@/i18n/messages";
import { useMessages, useChangeLocale } from "@/i18n/client";
import { useEffect, useId, useRef, useState, type ChangeEvent, type SubmitEvent } from "react";
import {
  ChevronRight,
  LoaderCircle,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Sun,
  Trash,
  Upload,
} from "lucide-react";

import { errorDetails, errorMessage } from "@/api/client";
import { useRemoveAvatar, useUpdateProfile, useUploadAvatar } from "@/api/userHooks";
import { useAuth } from "@/auth/useAuth";
import { Avatar } from "@/components/Avatar";
import { InstallApp } from "@/components/InstallApp";
import { Button, ErrorMessage, Field, Input, Sheet } from "@/components/ui";
import { ButtonLink } from "@/components/ButtonLink";
import { buttonClasses, segmentClasses, segmentedTrack } from "@/components/buttonStyles";
import { Page } from "@/components/Page";
import { Fact, FactList } from "@/components/FactList";
import { PageHeader } from "@/components/PageHeader";
import { PageTitle } from "@/components/PageTitle";
import { Waiting } from "@/routes/guards";
import { PhotoCrop } from "@/components/PhotoCrop";
import { avatarSrc, type Identity } from "@/lib/avatar";
import { ADMIN_ITEM, offeredTo } from "@/components/navItems";
import { cn } from "@/lib/cn";
import { linkClasses, pageSubtitle, pageTitle, sectionLabel } from "@/components/textStyles";
import { Link } from "@/lib/navigation";
import { IMAGE_TOO_LARGE_ERROR, IMAGE_UNREADABLE_ERROR, MAX_SOURCE_MB } from "@/lib/image";
import { applyTheme, storeTheme, storedTheme, type Theme } from "@/lib/theme";
import { useStoredState } from "@/lib/useStoredState";

function normalizedName(name: string | null): string | null {
  return name?.trim() || null;
}

const THEME_OPTIONS: { value: Theme; icon: typeof Sun }[] = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
];

export function ProfilePage() {
  const t = useMessages();

  const { user, loading, logout, reload } = useAuth();
  const updateProfile = useUpdateProfile();
  const uploadAvatar = useUploadAvatar();
  const removeAvatar = useRemoveAvatar();

  const savedName = user?.display_name ?? "";
  const [displayName, setDisplayName] = useState(savedName);
  const [editing, setEditing] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const [error, setError] = useFeedback("");
  const [pictureError, setPictureError] = useFeedback("");
  const [source, setSource] = useState<Blob | string | null>(null);
  const [pictureMenu, setPictureMenu] = useState(false);
  const [theme, setTheme] = useStoredState<Theme>("system", storedTheme);

  useEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      editButton.current?.focus();
    }
  }, [editing]);

  const selectTheme = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
    storeTheme(next);
  };

  if (loading) return <Waiting title={t.profile} />;

  if (!user) {
    return (
      <ProfileColumn>
        <PageHeader title={t.guest} />
        <p className="mt-2 text-sm text-fg-muted">{t.signInForLists}</p>
        <div className="mt-6 flex flex-col gap-2">
          <ButtonLink href="/login" variant="primary" size="lg">
            {t.signIn}
          </ButtonLink>
          <ButtonLink href="/register" variant="secondary" size="lg">
            {t.createAnAccount}
          </ButtonLink>
        </div>

        <Preferences theme={theme} onChange={selectTheme} className="mt-10" />
        <InstallApp />
      </ProfileColumn>
    );
  }

  const nameToSend = normalizedName(displayName);
  const nameUnchanged = nameToSend === normalizedName(user.display_name);

  const startEditing = () => {
    setDisplayName(savedName);
    setError(null);
    setNameSaved(false);
    setEditing(true);
  };

  const stopEditing = () => {
    returnFocus.current = true;
    setEditing(false);
  };

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    try {
      const updated = await updateProfile.mutateAsync({ display_name: nameToSend });
      await reload(updated);
      stopEditing();
      setNameSaved(true);
    } catch (caught) {
      setError((t) => errorMessage(t, caught, t.profileFailed));
    }
  };

  const adjustPicture = (photo: Blob | string | null) => {
    setPictureMenu(false);
    setPictureError(null);
    setSource(photo);
  };

  const savePicture = async (jpeg: Blob) => {
    setSource(null);
    try {
      await reload(await uploadAvatar.mutateAsync(jpeg));
    } catch (caught) {
      setPictureError((t) => pictureFailure(t, caught));
    }
  };

  const busy = uploadAvatar.isPending || removeAvatar.isPending;

  const onRemovePicture = async () => {
    setPictureError(null);
    setPictureMenu(false);
    try {
      await reload(await removeAvatar.mutateAsync());
    } catch (caught) {
      setPictureError((t) => errorMessage(t, caught, t.removePictureFailed));
    }
  };

  return (
    <ProfileColumn>
      <header className="mb-8 flex items-center gap-4">
        <div className="shrink-0">
          <PictureButton user={user} busy={busy} onClick={() => setPictureMenu(true)} />
          <span role="status" className="sr-only">
            {busy ? busyMessage(t, removeAvatar.isPending) : nameSaved ? t.nameSaved : ""}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className={cn(pageTitle, editing && "sr-only")}>{user.display_name || user.email}</h1>
          {editing ? (
            <form onSubmit={onSubmit} className="space-y-3">
              {error && <ErrorMessage>{error}</ErrorMessage>}
              <Field label={t.displayName} htmlFor="display-name" hint={t.displayNameHint}>
                <Input
                  autoFocus
                  id="display-name"
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && !updateProfile.isPending) stopEditing();
                  }}
                />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" loading={updateProfile.isPending} disabled={nameUnchanged}>
                  {t.save}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={updateProfile.isPending}
                  onClick={stopEditing}
                >
                  {t.cancel}
                </Button>
              </div>
            </form>
          ) : (
            <p className={cn(pageSubtitle, "flex flex-wrap items-center gap-x-3")}>
              <span className="capitalize">{t.roles[user.role]}</span>
              <button
                ref={editButton}
                type="button"
                onClick={startEditing}
                className={linkClasses(
                  "accent",
                  "-my-3 inline-flex min-h-11 items-center font-sans text-sm not-italic",
                )}
              >
                {t.editName}
              </button>
            </p>
          )}
        </div>
      </header>

      <PictureMenu
        open={pictureMenu}
        onClose={() => setPictureMenu(false)}
        hasPicture={Boolean(user.avatar_updated_at)}
        busy={busy}
        onPick={(event) => {
          adjustPicture(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
        onAdjust={() => adjustPicture(avatarSrc(user))}
        onRemove={() => void onRemovePicture()}
      />

      {source && (
        <PhotoCrop
          source={source}
          onApply={savePicture}
          onCancel={() => setSource(null)}
          onError={(error) => {
            setSource(null);
            setPictureError((t) => pictureFailure(t, error));
          }}
        />
      )}
      {pictureError && (
        <div className="mb-6">
          <ErrorMessage>{pictureError}</ErrorMessage>
        </div>
      )}

      <div className="mb-8 border-y border-line text-sm">
        <FactList layout="justified" className="py-3">
          <Fact label={t.email}>
            <span className="block truncate" title={user.email}>
              {user.email}
            </span>
          </Fact>
          <Fact label={t.password}>
            <RowLink href="/change-password">{t.changePassword}</RowLink>
          </Fact>
        </FactList>
        {offeredTo(ADMIN_ITEM, user) && (
          <FactList layout="justified" className="border-t border-line py-3 md:hidden">
            <Fact label={t.administration}>
              <RowLink href={ADMIN_ITEM.to}>{t.adminConsole}</RowLink>
            </Fact>
          </FactList>
        )}
      </div>

      <Preferences theme={theme} onChange={selectTheme} className="mt-8" />
      <InstallApp />

      <Button variant="ghost" className="mt-8 w-full" onClick={() => void logout()}>
        <LogOut aria-hidden className="size-4" />
        {t.signOut}
      </Button>
    </ProfileColumn>
  );
}

function ProfileColumn({ children }: { children: React.ReactNode }) {
  const t = useMessages();

  return (
    <Page width="form">
      <PageTitle name={t.profile} />
      <div className="max-w-md">{children}</div>
    </Page>
  );
}

function PictureButton({
  user,
  busy,
  onClick,
}: {
  user: Identity;
  busy: boolean;
  onClick: () => void;
}) {
  const t = useMessages();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-busy={busy}
      aria-label={t.editPicture}
      className={"group relative inline-flex cursor-pointer rounded-full"}
    >
      <Avatar user={user} size="lg" className={busy ? "opacity-50" : undefined} />
      <span
        aria-hidden
        className={cn(
          "absolute -right-0.5 -bottom-0.5 flex size-8 items-center justify-center rounded-full",
          "bg-accent text-fg-on-fill ring-2 ring-surface transition-colors",
          !busy && "group-hover:bg-accent-hover group-active:bg-accent-active",
        )}
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Pencil className="size-3.5" />}
      </span>
    </button>
  );
}

function PictureMenu({
  open,
  onClose,
  hasPicture,
  busy,
  onAdjust,
  onPick,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  hasPicture: boolean;
  busy: boolean;
  onAdjust: () => void;
  onPick: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
}) {
  const t = useMessages();

  return (
    <Sheet open={open} onClose={onClose} title={t.profilePicture}>
      <div className="space-y-2">
        <label
          className={cn(
            buttonClasses("secondary", "lg", "w-full"),
            "cursor-pointer focus-within:ring-2 focus-within:outline-hidden",
            busy && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={onPick}
          />
          <Upload aria-hidden className="size-4" />
          {busy ? t.working : hasPicture ? t.changePicture : t.addPicture}
        </label>
        {hasPicture && (
          <Button variant="secondary" className="w-full" disabled={busy} onClick={onAdjust}>
            {t.adjustPicture}
          </Button>
        )}
        {hasPicture && (
          <Button variant="ghost" className="w-full" disabled={busy} onClick={onRemove}>
            <Trash aria-hidden className="size-4" />
            {t.removePicture}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={linkClasses("accent", "-my-3 inline-flex min-h-11 items-center gap-0.5")}
    >
      {children}
      <ChevronRight aria-hidden className="size-4" />
    </Link>
  );
}

function busyMessage(t: Messages, removing: boolean): string {
  return removing ? t.removingPicture : t.savingPicture;
}

function pictureFailure(t: Messages, caught: unknown): string {
  if (caught instanceof Error && caught.name === IMAGE_TOO_LARGE_ERROR) {
    return t.photoTooLarge(MAX_SOURCE_MB);
  }
  if (caught instanceof Error && caught.name === IMAGE_UNREADABLE_ERROR) {
    return t.unreadableImage;
  }

  const message = errorMessage(t, caught, t.pictureFailed);
  const detail = errorDetails(t, caught).image;
  return detail ? `${message} ${detail}` : message;
}

function Preferences({
  theme,
  onChange,
  className,
}: {
  theme: Theme;
  onChange: (theme: Theme) => void;
  className?: string;
}) {
  const t = useMessages();

  const id = useId();

  return (
    <div className={className}>
      <h2 id={`${id}-heading`} className={cn(sectionLabel, "mb-2")}>
        {t.appearance}
      </h2>
      <fieldset aria-labelledby={`${id}-heading`} className={segmentedTrack}>
        {THEME_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={segmentClasses(theme === option.value, "flex-1 cursor-pointer")}
          >
            <input
              type="radio"
              name={`${id}-theme`}
              value={option.value}
              checked={theme === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <option.icon aria-hidden className="size-4" />
            {t[option.value]}
          </label>
        ))}
      </fieldset>
      <LanguageToggle />
    </div>
  );
}

function LanguageToggle() {
  const t = useMessages();
  const changeLocale = useChangeLocale();
  const id = useId();
  return (
    <div className="mt-6">
      <h2 id={id} className={cn(sectionLabel, "mb-2")}>
        {t.interfaceLanguage}
      </h2>
      <fieldset aria-labelledby={id} className={segmentedTrack}>
        {(["el", "en"] as const).map((locale) => (
          <label
            key={locale}
            lang={locale}
            className={segmentClasses(t.locale === locale, "flex-1 cursor-pointer")}
          >
            <input
              className="sr-only"
              type="radio"
              name={id}
              value={locale}
              checked={t.locale === locale}
              onChange={() => changeLocale(locale)}
            />
            {messages[locale].nativeName}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
