import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";

import { AdminGenresPage, AdminUsersPage } from "./AdminPages";
import { TestApp } from "@/test/app";
import { API, apiError, list, makeGenre, makeUser } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";
import { server } from "@/test/server";
import type { Genre, User } from "@/lib/types";

const admin = makeUser({ role: "admin" });

function serveGenres(...genres: Genre[]) {
  server.use(http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(genres))));
}

describe("admin console routing", () => {
  it.each([
    ["/admin/genres", "Genres"],
    ["/admin/users", "Users"],
  ])("sends a contributor away from %s", async (route, heading) => {
    renderWithProviders(<TestApp />, { user: makeUser({ role: "contributor" }), route });

    expect(await screen.findByRole("searchbox")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: heading })).not.toBeInTheDocument();
  });

  it("opens the console on its first screen", async () => {
    server.use(http.get(`${API}/api/v1/admin/users`, () => HttpResponse.json(list([]))));

    renderWithProviders(<TestApp />, { user: admin, route: "/admin" });

    const heading = await screen.findByRole("heading", { level: 1, name: "Users" });
    expect(heading.closest("header")).toHaveTextContent(/^Users$/);
  });

  it("waits for the session before deciding", async () => {
    renderWithProviders(<TestApp />, {
      user: null,
      auth: { loading: true },
      route: "/admin/genres",
    });

    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("keeps the console lit on a screen the entry does not name", async () => {
    renderWithProviders(<TestApp />, { user: admin, route: "/admin/genres" });

    const entries = await screen.findAllByRole("link", { name: "Admin" });
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry).toHaveAttribute("aria-current", "page");
    }
  });
});

describe("AdminUsersPage", () => {
  function serveUsers(...users: User[]) {
    const asked: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/api/v1/admin/users`, ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json(list(users));
      }),
    );
    return asked;
  }

  it("names each account by its display name with the address beneath", async () => {
    serveUsers(
      makeUser({ id: "user-2", email: "named@example.com", display_name: "Μαρίνα" }),
      makeUser({ id: "user-3", email: "anonymous@example.com", display_name: null }),
    );

    renderWithProviders(<AdminUsersPage />, { user: admin });

    expect(await screen.findByText("Μαρίνα")).toBeInTheDocument();
    expect(screen.getByText("named@example.com")).toBeInTheDocument();
    expect(screen.getByText("anonymous@example.com")).toBeInTheDocument();
  });

  it("says a failed fetch failed rather than that no users matched", async () => {
    server.use(
      http.get(`${API}/api/v1/admin/users`, () =>
        apiError(500, "internal_error", "Something went wrong."),
      ),
    );

    renderWithProviders(<AdminUsersPage />, { user: admin });

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(screen.queryByText("No users matched.")).not.toBeInTheDocument();
  });

  it("asks the server for what is searched and the role filtered on", async () => {
    const asked = serveUsers();

    renderWithProviders(<AdminUsersPage />, { user: admin });

    expect(await screen.findByText("No users matched.")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Filter by role"), "contributor");
    await userEvent.type(screen.getByLabelText("Search users"), "singer");

    await waitFor(() => {
      const last = asked.at(-1);
      expect(last?.get("q")).toBe("singer");
      expect(last?.get("role")).toBe("contributor");
    });
  });

  it("loads the remaining users and starts a new role filter at offset zero", async () => {
    const asked: number[] = [];
    server.use(
      http.get(`${API}/api/v1/admin/users`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        const offset = Number(params.get("offset"));
        asked.push(offset);
        const rows = params.has("role")
          ? []
          : [makeUser({ id: String(offset), email: `user${offset}@example.com` })];
        return HttpResponse.json(list(rows, { offset, total: rows.length ? 2 : 0, limit: 1 }));
      }),
    );
    renderWithProviders(<AdminUsersPage />, { user: admin });
    expect(await screen.findByText("1 of 2 users")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Load more users" }));
    expect(await screen.findByText("user1@example.com")).toBeVisible();
    expect(screen.getByText("user0@example.com")).toBeVisible();
    expect(screen.queryByText("Load more users")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Filter by role"), "contributor");
    await screen.findByText("No users matched.");
    expect(asked).toEqual([0, 1, 0]);
  });

  it("changes an account's role", async () => {
    serveUsers(makeUser({ id: "user-2", email: "named@example.com", role: "user" }));
    let sent: { id: string; role: string } | null = null;
    server.use(
      http.patch(`${API}/api/v1/admin/users/:id/role`, async ({ params, request }) => {
        const body = (await request.json()) as { role: string };
        sent = { id: String(params.id), role: body.role };
        return HttpResponse.json(makeUser({ id: "user-2", role: "contributor" }));
      }),
    );

    renderWithProviders(<AdminUsersPage />, { user: admin });

    await userEvent.selectOptions(
      await screen.findByLabelText("Role for named@example.com"),
      "contributor",
    );

    await waitFor(() => expect(sent).toEqual({ id: "user-2", role: "contributor" }));
  });

  it("says why a role change was refused", async () => {
    serveUsers(makeUser({ id: "user-2", email: "named@example.com", role: "admin" }));
    server.use(
      http.patch(`${API}/api/v1/admin/users/:id/role`, () =>
        apiError(409, "conflict", "The last admin cannot be demoted."),
      ),
    );

    renderWithProviders(<AdminUsersPage />, { user: admin });

    await userEvent.selectOptions(
      await screen.findByLabelText("Role for named@example.com"),
      "user",
    );

    expect(await screen.findByText("The last admin cannot be demoted.")).toBeInTheDocument();
  });
});

describe("AdminGenresPage", () => {
  it("lists each genre with what it is on", async () => {
    serveGenres(makeGenre({ name: "Ρεμπέτικο", slug: "rempetiko", song_count: 12 }));

    renderWithProviders(<AdminGenresPage />, { user: admin });

    expect(await screen.findByText("Ρεμπέτικο")).toBeInTheDocument();
    expect(screen.getByText(/12 songs/)).toBeInTheDocument();
  });

  it("says a failed fetch failed rather than showing an empty catalog", async () => {
    server.use(
      http.get(`${API}/api/v1/genres`, () =>
        apiError(500, "internal_error", "Something went wrong."),
      ),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(screen.queryByText("No genres yet")).not.toBeInTheDocument();
  });

  it("adds a genre and shows it without a reload", async () => {
    const posted: string[] = [];
    let genres: Genre[] = [];
    server.use(
      http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(genres))),
      http.post(`${API}/api/v1/genres`, async ({ request }) => {
        const body = (await request.json()) as { name: string };
        posted.push(body.name);
        const created = makeGenre({ id: "genre-new", name: body.name, slug: "entechno" });
        genres = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: /New genre/ }));
    await userEvent.type(screen.getByLabelText("Name"), "  Έντεχνο  ");
    await userEvent.click(screen.getByRole("button", { name: "Add genre" }));

    await waitFor(() => expect(posted).toEqual(["Έντεχνο"]));
    expect(await screen.findByText("Έντεχνο")).toBeInTheDocument();
  });

  it("reports a refusal without closing the sheet", async () => {
    server.use(
      http.post(`${API}/api/v1/genres`, () =>
        apiError(409, "conflict", "That genre already exists."),
      ),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: /New genre/ }));
    await userEvent.type(screen.getByLabelText("Name"), "Ρεμπέτικο");
    await userEvent.click(screen.getByRole("button", { name: "Add genre" }));

    expect(await screen.findByText("That genre already exists.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Ρεμπέτικο");
  });

  it("puts the server's reason for a name under the field", async () => {
    server.use(
      http.post(`${API}/api/v1/genres`, () =>
        apiError(422, "validation_error", "Check the highlighted fields.", {
          name: "Name is too long.",
        }),
      ),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: /New genre/ }));
    await userEvent.type(screen.getByLabelText("Name"), "Ρεμπέτικο");
    await userEvent.click(screen.getByRole("button", { name: "Add genre" }));

    expect(await screen.findByText("Check the highlighted fields.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("Name is too long.");
  });

  it("opens a rename without the refused create's error", async () => {
    serveGenres(makeGenre({ id: "genre-9", name: "Ροκ" }));
    server.use(
      http.post(`${API}/api/v1/genres`, () =>
        apiError(409, "conflict", "That genre already exists."),
      ),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: /New genre/ }));
    await userEvent.type(screen.getByLabelText("Name"), "Ροκ");
    await userEvent.click(screen.getByRole("button", { name: "Add genre" }));
    await screen.findByText("That genre already exists.");

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByLabelText("Name")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Rename Ροκ" }));

    expect(screen.getByLabelText("Name")).toHaveValue("Ροκ");
    expect(screen.queryByText("That genre already exists.")).not.toBeInTheDocument();
  });

  it("renames a genre from the name it has", async () => {
    serveGenres(makeGenre({ id: "genre-9", name: "Ροκ", song_count: 3 }));
    let sent: { id: string; name: string } | null = null;
    server.use(
      http.patch(`${API}/api/v1/genres/:id`, async ({ params, request }) => {
        const body = (await request.json()) as { name: string };
        sent = { id: String(params.id), name: body.name };
        return HttpResponse.json(makeGenre({ id: "genre-9", name: body.name }));
      }),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: "Rename Ροκ" }));
    const field = screen.getByLabelText("Name");
    expect(field).toHaveValue("Ροκ");

    await userEvent.clear(field);
    await userEvent.type(field, "Rock");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));

    await waitFor(() => expect(sent).toEqual({ id: "genre-9", name: "Rock" }));
  });

  it("unsettles the caches a genre name rides inside", async () => {
    serveGenres(makeGenre({ id: "genre-9", name: "Ροκ" }));
    server.use(
      http.patch(`${API}/api/v1/genres/:id`, () =>
        HttpResponse.json(makeGenre({ id: "genre-9", name: "Rock" })),
      ),
    );

    const { queryClient } = renderWithProviders(<AdminGenresPage />, { user: admin });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await userEvent.click(await screen.findByRole("button", { name: "Rename Ροκ" }));
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Rock");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));

    await waitFor(() => {
      const unsettled = invalidate.mock.calls.map((call) => String(call[0]?.queryKey));
      for (const key of [["genres"], ["songs"], ["song"], ["list"]]) {
        expect(unsettled).toContain(String(key));
      }
    });
  });

  it("keeps the delete confirmation open on a refusal", async () => {
    serveGenres(makeGenre({ id: "genre-9", name: "Ροκ", song_count: 2 }));
    server.use(
      http.delete(`${API}/api/v1/genres/:id`, () =>
        apiError(409, "conflict", "Genre is still referenced by other records."),
      ),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: "Delete Ροκ" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText("Genre is still referenced by other records."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("says how many songs lose the label before deleting one", async () => {
    serveGenres(makeGenre({ id: "genre-9", name: "Ροκ", song_count: 12 }));
    let deleted = "";
    server.use(
      http.delete(`${API}/api/v1/genres/:id`, ({ params }) => {
        deleted = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(<AdminGenresPage />, { user: admin });

    await userEvent.click(await screen.findByRole("button", { name: "Delete Ροκ" }));
    expect(screen.getByText(/12 songs will lose this label/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleted).toBe("genre-9"));
  });
});
