import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { keys } from "@/api/hooks";
import { CatalogEditor } from "./CatalogEditor";
import { BrowsePage } from "@/routes/BrowsePage";
import { stubImagePipeline } from "@/test/canvas";
import { API, apiError, list, makeGenre, makePerson, makeUser } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";
import { server } from "@/test/server";

const admin = makeUser({ role: "admin" });
const person = makePerson({
  bio: "Early life",
  nicknames: ["First"],
  birth_date: "1910",
  photo_updated_at: "2026-01-01",
});
const genre = makeGenre({ slug: "jazz" });

describe("Catalog editors", () => {
  it.each([null, makeUser({ role: "contributor" }), makeUser({ role: "user" })])(
    "hides both controls for non-admins",
    (user) => {
      renderWithProviders(
        <>
          <CatalogEditor person={person} />
          <CatalogEditor genre={genre} />
        </>,
        { user },
      );
      expect(screen.queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
    },
  );
  it("waits for the session to restore", () => {
    renderWithProviders(<CatalogEditor person={person} />, {
      user: admin,
      auth: { loading: true },
    });
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
  });
  it("edits a profile and removes the photo in the same save", async () => {
    let saved: unknown;
    server.use(
      http.put(`${API}/api/v1/people/${person.id}/profile`, async ({ request }) => {
        saved = await request.json();
        return HttpResponse.json({ ...person, nicknames: ["First", "Second"] });
      }),
    );
    const { queryClient } = renderWithProviders(<CatalogEditor person={person} />, { user: admin });
    const searches = [
      keys.people("Second"),
      keys.songs({ q: "Second" }),
      keys.songPages({ q: "Second" }),
    ];
    const home = keys.songPages({ sort: "newest" });
    for (const key of [...searches, home]) {
      queryClient.setQueryDefaults(key, { gcTime: Infinity });
      queryClient.setQueryData(key, list([]));
    }
    await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    expect(screen.getByLabelText("Date of birth")).toHaveValue("1910");
    await userEvent.type(screen.getByLabelText("Bio"), " continued");
    await userEvent.type(screen.getByLabelText("Nicknames"), "{enter}Second");
    await userEvent.type(screen.getByLabelText("Date of death"), "1990-04");
    await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    for (const key of searches) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(home)?.isInvalidated).toBe(false);
    expect(saved).toEqual({
      bio: "Early life continued",
      nicknames: ["First", "Second"],
      birth_date: "1910",
      death_date: "1990-04",
      photo: "",
    });
  });
  it("previews the replacement and keeps it after a rejected save", async () => {
    const pipeline = stubImagePipeline();
    let saved: unknown;
    server.use(
      http.put(`${API}/api/v1/people/${person.id}/profile`, async ({ request }) => {
        saved = await request.json();
        return apiError(422, "validation_failed", "Enter a valid date.");
      }),
    );
    renderWithProviders(<CatalogEditor person={person} />, { user: admin });
    await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    await userEvent.upload(
      screen.getByLabelText("Profile photo"),
      new File(["portrait"], "photo.jpg", { type: "image/jpeg" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Use photo" }));
    const bytes = "/9j/2Q==";
    await waitFor(() =>
      expect(screen.getByAltText("Profile preview")).toHaveAttribute(
        "src",
        `data:image/jpeg;base64,${bytes}`,
      ),
    );
    expect(pipeline.canvases).toEqual([[256, 256]]);
    await userEvent.type(screen.getByLabelText("Date of death"), "190");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter a valid date.")).toBeInTheDocument();
    expect(saved).toMatchObject({ photo: bytes, death_date: "190" });
    expect(screen.getByLabelText("Date of death")).toHaveValue("190");
    expect(screen.getByAltText("Profile preview")).toHaveAttribute(
      "src",
      `data:image/jpeg;base64,${bytes}`,
    );
  });
  it("cancels a saved photo adjustment without losing other artist edits", async () => {
    stubImagePipeline();
    server.use(http.get(`/api/v1/people/${person.id}/photo`, () => new HttpResponse("photo")));
    renderWithProviders(<CatalogEditor person={person} />, { user: admin });
    await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    await userEvent.type(screen.getByLabelText("Bio"), " draft");
    await userEvent.click(screen.getByRole("button", { name: "Adjust photo" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Use photo" })).toBeEnabled());
    const dialog = screen.getByRole("dialog", { name: "Adjust photo" });
    const backdrop = dialog.querySelector("[data-dialog-dismiss]");
    if (!backdrop) throw new Error("Missing backdrop");
    await userEvent.click(backdrop);
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByLabelText("Bio")).toHaveValue("Early life draft");
  });

  it("keeps the previous picture if decoding fails", async () => {
    renderWithProviders(<CatalogEditor person={person} />, { user: admin });
    await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("invalid photo")));
    const original = screen.getByAltText("Profile preview").getAttribute("src");
    await userEvent.upload(
      screen.getByLabelText("Profile photo"),
      new File(["bad"], "bad.png", { type: "image/png" }),
    );
    expect(await screen.findByText(/Choose a readable photo/)).toBeInTheDocument();
    expect(screen.getByAltText("Profile preview")).toHaveAttribute("src", original);
  });
  it("loads the description only when editing and prevents a failed read from clearing it", async () => {
    let reads = 0;
    server.use(
      http.get(`${API}/api/v1/genres/${genre.id}/description`, () => {
        reads++;
        return reads === 1
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json({ description: "Existing text" });
      }),
    );
    renderWithProviders(<CatalogEditor genre={genre} compact />, { user: admin });
    expect(reads).toBe(0);
    await userEvent.click(await screen.findByRole("button", { name: /Edit description/ }));
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    await userEvent.click(retry);
    expect(await screen.findByLabelText("Description")).toHaveValue("Existing text");
  });
  it("updates the public genre page after saving", async () => {
    let description = "Early recordings";
    server.use(
      http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list([genre]))),
      http.get(`${API}/api/v1/genres/${genre.id}/description`, () =>
        HttpResponse.json({ description }),
      ),
      http.put(`${API}/api/v1/genres/${genre.id}/description`, async ({ request }) => {
        description = ((await request.json()) as { description: string }).description;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders(<BrowsePage />, { user: admin, route: "/?genre_slug=jazz" });
    await userEvent.click(await screen.findByRole("button", { name: "Edit description" }));
    await userEvent.type(await screen.findByLabelText("Description"), " in Athens");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText("Early recordings in Athens", { selector: "p" }),
    ).toBeInTheDocument();
  });
});
