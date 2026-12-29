import { screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext } from "@/auth/context";
import { useAuth } from "@/auth/useAuth";
import type { User } from "@/lib/types";
import { ProfilePage } from "@/routes/ProfilePage";
import { stubImagePipeline, type ImagePipelineStub } from "@/test/canvas";
import { deferred } from "@/test/deferred";
import { API, apiError, makeUser } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";
import { server } from "@/test/server";

const photo = () => new File(["pretend jpeg"], "portrait.jpg", { type: "image/jpeg" });

const openPictureMenu = () => userEvent.click(screen.getByRole("button", { name: "Edit picture" }));

function LiveAccount({ start }: { start: User }) {
  const stub = useAuth();
  const [user, setUser] = useState(start);

  return (
    <AuthContext.Provider
      value={{
        ...stub,
        user,
        reload: async (next) => {
          if (next) setUser(next);
        },
      }}
    >
      <ProfilePage />
    </AuthContext.Provider>
  );
}

describe("ProfilePage", () => {
  it("offers a guest sign-in, sign-up and the theme switch", () => {
    renderWithProviders(<ProfilePage />, { user: null });

    expect(screen.getByRole("heading", { name: /browsing as a guest/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("group", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install Songfolio" })).toBeVisible();
  });

  it("does not show the guest page while the session is being restored", () => {
    renderWithProviders(<ProfilePage />, { user: null, auth: { loading: true } });

    expect(screen.queryByRole("heading", { name: /browsing as a guest/i })).not.toBeInTheDocument();
  });

  it("applies the chosen theme at once and remembers it for the next load", async () => {
    renderWithProviders(<ProfilePage />, { user: makeUser() });
    expect(screen.getByRole("button", { name: "Install Songfolio" })).toBeVisible();

    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("lyrics:theme")).toBe("dark");

    await userEvent.click(screen.getByRole("radio", { name: "Light" }));

    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("lyrics:theme")).toBe("light");
  });

  const editName = () => userEvent.click(screen.getByRole("button", { name: "Edit name" }));

  it("saves a trimmed display name and hands the updated account back", async () => {
    const updated = makeUser({ display_name: "Μαρία" });
    let sent: unknown;
    server.use(
      http.patch(`${API}/api/v1/me`, async ({ request }) => {
        sent = ((await request.json()) as { display_name: unknown }).display_name;
        return HttpResponse.json(updated);
      }),
    );
    const reload = vi.fn();

    renderWithProviders(<ProfilePage />, {
      user: makeUser({ display_name: null }),
      auth: { reload },
    });
    expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument();
    await editName();
    expect(screen.getByLabelText("Display name")).toHaveFocus();
    expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription(
      "Shown instead of your email",
    );
    await userEvent.type(screen.getByLabelText("Display name"), "  Μαρία  ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(sent).toBe("Μαρία"));
    expect(reload).toHaveBeenCalledWith(updated);
    await waitFor(() => expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("Name saved");
    expect(screen.getByRole("button", { name: "Edit name" })).toHaveFocus();
  });

  it("shows the name as stored once a save replaces the account", async () => {
    server.use(
      http.patch(`${API}/api/v1/me`, () =>
        HttpResponse.json(makeUser({ display_name: "Μαρία Κ." })),
      ),
    );
    const start = makeUser({ display_name: null });

    renderWithProviders(<LiveAccount start={start} />, { user: start });
    await editName();
    await userEvent.type(screen.getByLabelText("Display name"), "  Μαρία Κ.  ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Μαρία Κ." })).toBeVisible();
  });

  it("clears the display name with null rather than an empty string", async () => {
    let sent: unknown = "unset";
    server.use(
      http.patch(`${API}/api/v1/me`, async ({ request }) => {
        sent = ((await request.json()) as { display_name: unknown }).display_name;
        return HttpResponse.json(makeUser({ display_name: null }));
      }),
    );

    renderWithProviders(<ProfilePage />, { user: makeUser({ display_name: "Μαρία" }) });
    await editName();
    await userEvent.clear(screen.getByLabelText("Display name"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(sent).toBeNull());
  });

  it("offers a save only while the name differs from the stored one", async () => {
    renderWithProviders(<ProfilePage />, { user: makeUser({ display_name: "Μαρία" }) });
    await editName();
    const field = screen.getByLabelText("Display name");
    const save = screen.getByRole("button", { name: "Save" });

    expect(field).toHaveValue("Μαρία");
    expect(save).toBeDisabled();

    await userEvent.type(field, "  ");
    expect(save).toBeDisabled();

    await userEvent.type(field, " Κ.");
    expect(save).toBeEnabled();

    await userEvent.clear(field);
    await userEvent.type(field, "Μαρία");
    expect(save).toBeDisabled();
  });

  it.each([
    ["Cancel", () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", () => userEvent.keyboard("{Escape}")],
  ])("closes the editor on %s, keeping the stored name", async (_, close) => {
    renderWithProviders(<ProfilePage />, { user: makeUser({ display_name: "Μαρία" }) });
    await editName();
    await userEvent.type(screen.getByLabelText("Display name"), " Κ.");

    await close();

    expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Μαρία" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Edit name" })).toHaveFocus();
    await editName();
    expect(screen.getByLabelText("Display name")).toHaveValue("Μαρία");
  });

  it("holds the editor open while a save is in flight", async () => {
    let release = () => {};
    server.use(
      http.patch(`${API}/api/v1/me`, async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return apiError(500, "internal", "Something went wrong.");
      }),
    );

    renderWithProviders(<ProfilePage />, { user: makeUser() });
    await editName();
    await userEvent.type(screen.getByLabelText("Display name"), "Μαρία");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled());
    await userEvent.keyboard("{Escape}");
    expect(screen.getByLabelText("Display name")).toBeInTheDocument();

    release();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });

  it("says so when the display name cannot be saved, and stays open", async () => {
    server.use(
      http.patch(`${API}/api/v1/me`, () => apiError(500, "internal", "Something went wrong.")),
    );
    const reload = vi.fn();

    renderWithProviders(<ProfilePage />, { user: makeUser(), auth: { reload } });
    await editName();
    await userEvent.type(screen.getByLabelText("Display name"), "Μαρία");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Display name")).toHaveValue("Μαρία");
  });

  it("clears a failed save's error once the name is edited", async () => {
    server.use(
      http.patch(`${API}/api/v1/me`, () => apiError(500, "internal", "Something went wrong.")),
    );

    renderWithProviders(<ProfilePage />, { user: makeUser() });
    await editName();
    const field = screen.getByLabelText("Display name");
    await userEvent.type(field, "Μαρία");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");

    await userEvent.clear(field);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("titles the page with the reader, and sets out the account as facts", () => {
    renderWithProviders(<ProfilePage />, {
      user: makeUser({ display_name: "Μαρία", email: "maria@example.com", role: "contributor" }),
    });

    expect(screen.getByRole("heading", { level: 1, name: "Μαρία" })).toBeInTheDocument();
    expect(screen.getByText("contributor")).toBeInTheDocument();
    expect(screen.getByText("Email").nextElementSibling).toHaveTextContent("maria@example.com");
    expect(screen.getByRole("link", { name: "Change password" })).toHaveAttribute(
      "href",
      "/change-password",
    );
  });

  it("titles the page with the email when there is no display name", () => {
    renderWithProviders(<ProfilePage />, {
      user: makeUser({ display_name: null, email: "maria@example.com" }),
    });

    expect(
      screen.getByRole("heading", { level: 1, name: "maria@example.com" }),
    ).toBeInTheDocument();
  });

  it("signs out from the button at the foot of the page", async () => {
    const logout = vi.fn(async () => {});

    renderWithProviders(<ProfilePage />, { user: makeUser(), auth: { logout } });
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(logout).toHaveBeenCalledOnce();
  });

  it("leads an admin to the console, on a phone", () => {
    renderWithProviders(<ProfilePage />, { user: makeUser({ role: "admin" }) });

    const link = screen.getByRole("link", { name: "Admin console" });
    expect(link).toHaveAttribute("href", "/admin");
    expect(link.closest("dl")).toHaveClass("md:hidden");
  });

  it("offers no console to anyone else", () => {
    renderWithProviders(<ProfilePage />, { user: makeUser({ role: "contributor" }) });

    expect(screen.queryByRole("link", { name: "Admin console" })).not.toBeInTheDocument();
  });
});

describe("ProfilePage pictures", () => {
  let pipeline: ImagePipelineStub;

  beforeEach(() => {
    pipeline = stubImagePipeline();
  });

  it("uploads the prepared square and hands the updated account back to the context", async () => {
    const stored = makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" });
    let uploaded: { bytes: number; type: string | null } | null = null;
    server.use(
      http.post(`${API}/api/v1/me/avatar`, async ({ request }) => {
        const body = await request.arrayBuffer();
        uploaded = { bytes: body.byteLength, type: request.headers.get("Content-Type") };
        return HttpResponse.json(stored);
      }),
    );
    const reload = vi.fn();

    renderWithProviders(<ProfilePage />, { user: makeUser(), auth: { reload } });
    await openPictureMenu();
    await userEvent.upload(screen.getByLabelText("Add picture"), photo());
    await userEvent.click(await screen.findByRole("button", { name: "Use photo" }));

    await waitFor(() => expect(uploaded).not.toBeNull());
    expect(uploaded).toEqual({ bytes: pipeline.output.size, type: "image/jpeg" });

    await waitFor(() => expect(reload).toHaveBeenCalledWith(stored));
  });

  it("can reframe an existing picture and cancel without uploading", async () => {
    const user = makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" });
    server.use(http.get(`${API}/api/v1/users/${user.id}/avatar`, () => new HttpResponse("photo")));
    const reload = vi.fn();
    renderWithProviders(<ProfilePage />, { user, auth: { reload } });
    await openPictureMenu();
    await userEvent.click(screen.getByRole("button", { name: "Adjust picture" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Use photo" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("offers removal only to an account that has a picture", async () => {
    const { unmount } = renderWithProviders(<ProfilePage />, { user: makeUser() });

    await openPictureMenu();
    expect(screen.getByLabelText("Add picture")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove picture" })).not.toBeInTheDocument();
    unmount();

    renderWithProviders(<ProfilePage />, {
      user: makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" }),
    });

    await openPictureMenu();
    expect(screen.getByLabelText("Change picture")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove picture" })).toBeInTheDocument();
  });

  it("closes the cropper as soon as a picture is confirmed, before the upload lands", async () => {
    const stored = makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" });
    const [landed, land] = deferred();
    server.use(
      http.post(`${API}/api/v1/me/avatar`, async () => {
        await landed;
        return HttpResponse.json(stored);
      }),
    );

    renderWithProviders(<ProfilePage />, { user: makeUser() });

    await openPictureMenu();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await userEvent.upload(screen.getByLabelText("Add picture"), photo());
    await userEvent.click(await screen.findByRole("button", { name: "Use photo" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await openPictureMenu();
    expect(screen.getByLabelText("Working…")).toBeDisabled();

    expect(screen.getByRole("status")).toHaveTextContent("Saving your picture…");

    screen.getByRole("button", { name: "Close" }).focus();

    land();
    await waitFor(() => expect(screen.getByLabelText("Add picture")).toBeEnabled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("returns focus to the pencil when the menu closes", async () => {
    server.use(
      http.delete(`${API}/api/v1/me/avatar`, () =>
        HttpResponse.json(makeUser({ avatar_updated_at: null })),
      ),
    );

    renderWithProviders(<ProfilePage />, {
      user: makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" }),
    });
    const trigger = screen.getByRole("button", { name: "Edit picture" });

    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Remove picture" }));

    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("removes a picture and hands that account back too", async () => {
    const cleared = makeUser({ avatar_updated_at: null });
    server.use(http.delete(`${API}/api/v1/me/avatar`, () => HttpResponse.json(cleared)));
    const reload = vi.fn();

    renderWithProviders(<ProfilePage />, {
      user: makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" }),
      auth: { reload },
    });
    await openPictureMenu();
    await userEvent.click(screen.getByRole("button", { name: "Remove picture" }));

    await waitFor(() => expect(reload).toHaveBeenCalledWith(cleared));
  });

  it("says so when the API refuses the picture", async () => {
    server.use(
      http.post(`${API}/api/v1/me/avatar`, () =>
        apiError(422, "validation_failed", "That picture is too large.", {
          image: "Use a picture under 1024 KB.",
        }),
      ),
    );

    renderWithProviders(<ProfilePage />, { user: makeUser() });
    await openPictureMenu();
    await userEvent.upload(screen.getByLabelText("Add picture"), photo());
    await userEvent.click(await screen.findByRole("button", { name: "Use photo" }));

    expect(
      await screen.findByText("That picture is too large. Use a picture under 1024 KB."),
    ).toBeInTheDocument();
  });

  it("says so when the picture cannot be removed, and keeps the account as it was", async () => {
    server.use(
      http.delete(`${API}/api/v1/me/avatar`, () =>
        apiError(500, "internal", "Something went wrong."),
      ),
    );
    const reload = vi.fn();

    renderWithProviders(<ProfilePage />, {
      user: makeUser({ avatar_updated_at: "2026-08-22T20:00:00Z" }),
      auth: { reload },
    });
    await openPictureMenu();
    await userEvent.click(screen.getByRole("button", { name: "Remove picture" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps an unsaved display name while a picture is uploaded", async () => {
    const stored = makeUser({ display_name: null });
    server.use(
      http.post(`${API}/api/v1/me/avatar`, () =>
        HttpResponse.json({ ...stored, avatar_updated_at: "2026-08-22T20:00:00Z" }),
      ),
    );

    renderWithProviders(<LiveAccount start={stored} />, { user: stored });
    await userEvent.click(screen.getByRole("button", { name: "Edit name" }));
    const field = screen.getByLabelText("Display name");
    await userEvent.type(field, "Μαρία Κ.");
    await openPictureMenu();
    await userEvent.upload(screen.getByLabelText("Add picture"), photo());
    await userEvent.click(await screen.findByRole("button", { name: "Use photo" }));

    await openPictureMenu();
    expect(await screen.findByLabelText("Change picture")).toBeInTheDocument();
    expect(field).toHaveValue("Μαρία Κ.");
  });

  it("names the size when the photo is too large to prepare", async () => {
    renderWithProviders(<ProfilePage />, { user: makeUser() });
    const huge = photo();
    Object.defineProperty(huge, "size", { value: 40 * 1024 * 1024 });

    await openPictureMenu();
    await userEvent.upload(screen.getByLabelText("Add picture"), huge);

    expect(
      await screen.findByText("That photo is too large to prepare. Use one under 20 MB."),
    ).toBeInTheDocument();
  });

  it("says so when the browser cannot read the file", async () => {
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("unsupported format")));

    renderWithProviders(<ProfilePage />, { user: makeUser() });
    await openPictureMenu();
    await userEvent.upload(screen.getByLabelText("Add picture"), photo());

    expect(
      await screen.findByText("That image could not be read. Try a JPEG or PNG photo."),
    ).toBeInTheDocument();
  });
});
