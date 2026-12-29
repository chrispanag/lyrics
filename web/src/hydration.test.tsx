import { act, waitFor, within } from "@testing-library/react";
import { type DehydratedState, QueryClient, dehydrate, hydrate } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { AuthProvider } from "@/auth/AuthProvider";
import { storeUser } from "@/auth/storedUser";
import { storeFontSize } from "@/lib/fontSize";
import type { User } from "@/lib/types";
import { storeTheme } from "@/lib/theme";
import CatalogPage from "@/app/(shell)/(reader)/catalogPage";
import { catalogGenres, catalogList, catalogSongs } from "@/test/catalog";
import { API, list, listById, makePerson, makeUser } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";
import { handover } from "@/test/serverTree";
import { server } from "@/test/server";
import { TestProviders } from "@/test/TestProviders";
import { TestApp } from "@/test/app";

vi.mock("@/auth/session", () => ({
  OTP_LOGIN_CONFIG_ID: "",
  getAccessToken: () => new Promise<string | null>(() => {}),
  sessionClient: () => Promise.reject(new Error("the SDK is not for specs")),
}));

function clientWith(state: DehydratedState): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  hydrate(client, state);
  return client;
}

async function dataFor(route: string, user: User | null): Promise<DehydratedState> {
  const { queryClient, unmount } = renderWithProviders(<TestApp />, { route, user });
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await act(async () => {});
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  const state = dehydrate(queryClient);
  unmount();
  return state;
}

async function hydrationProblems(
  build: (client: QueryClient) => ReactElement,
  { state, seed }: { state: DehydratedState; seed?: () => void },
): Promise<{ problems: string[]; container: HTMLElement }> {
  localStorage.clear();
  const refuse = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("A server has no storage.");
  });
  const html = renderToString(build(clientWith(state)));
  refuse.mockRestore();

  seed?.();

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);

  const problems: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    problems.push(args.map(String).join(" "));
  });

  const root = await act(async () =>
    hydrateRoot(container, build(clientWith(state)), {
      onRecoverableError: (error) => problems.push(String(error)),
    }),
  );
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });

  return { problems, container };
}

function stubbed(route: string, user: User | null) {
  return (client: QueryClient) => (
    <TestProviders queryClient={client} route={route} user={user}>
      <TestApp />
    </TestProviders>
  );
}

describe("hydrating over a server render", () => {
  const reader = makeUser({ display_name: "Νίκος" });

  it("agrees about the catalog and its shell", async () => {
    const state = await dataFor("/", reader);

    const { problems, container } = await hydrationProblems(stubbed("/", reader), { state });

    expect(problems).toEqual([]);
    expect(container).toHaveTextContent(catalogSongs[0]?.title ?? "");
  });

  it("agrees about a person's songs, from what the catalog route read", async () => {
    server.use(
      http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list(catalogSongs))),
      http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(catalogGenres))),
    );
    const person = makePerson({ id: "a5ec6a45-541c-4b8f-b3a0-c8ac8aa57e81" });
    const route = `/?person=${person.id}`;
    const tree = await CatalogPage({ searchParams: Promise.resolve({ person: person.id }) });
    const state = handover(tree)?.props.state ?? { queries: [], mutations: [] };

    const { problems, container } = await hydrationProblems(stubbed(route, null), { state });

    expect(problems).toEqual([]);
    expect(container).toHaveTextContent(catalogSongs[4]?.title ?? "");
    expect(document.title).toBe(`${person.name} – Songs and lyrics — Songfolio`);
  });

  it("agrees about a song page reached from a list", async () => {
    server.use(listById(catalogList(3)));
    const route = `/songs/${catalogSongs[0]?.slug}?list=list-1`;
    const state = await dataFor(route, null);

    const { problems, container } = await hydrationProblems(stubbed(route, null), {
      state,
      seed: () => storeFontSize(3),
    });

    await waitFor(() =>
      expect(within(container).getByRole("button", { name: "Increase text size" })).toBeDisabled(),
    );
    expect(problems).toEqual([]);
    expect(container).toHaveTextContent(catalogSongs[0]?.title ?? "");
  });

  it("agrees about a public list read as a guest", async () => {
    server.use(listById(catalogList(3)));
    const state = await dataFor("/lists/list-1", null);

    const { problems, container } = await hydrationProblems(
      (client) => (
        <TestProviders queryClient={client} route="/lists/list-1">
          <AuthProvider>
            <TestApp />
          </AuthProvider>
        </TestProviders>
      ),
      { state, seed: () => storeUser(reader) },
    );

    await waitFor(() => expect(container).toHaveTextContent("Νίκος"));
    expect(problems).toEqual([]);
    expect(container).toHaveTextContent(catalogSongs[2]?.title ?? "");
  });

  it("agrees about the profile's theme switch", async () => {
    const state = await dataFor("/profile", reader);

    const { problems, container } = await hydrationProblems(stubbed("/profile", reader), {
      state,
      seed: () => storeTheme("dark"),
    });

    await waitFor(() =>
      expect(within(container).getByRole("radio", { name: "Dark" })).toBeChecked(),
    );
    expect(problems).toEqual([]);
  });

  it("agrees about who is signed in, then paints the remembered user", async () => {
    const state = await dataFor("/", null);

    const { problems, container } = await hydrationProblems(
      (client) => (
        <TestProviders queryClient={client} route="/">
          <AuthProvider>
            <TestApp />
          </AuthProvider>
        </TestProviders>
      ),
      { state, seed: () => storeUser(reader) },
    );

    await waitFor(() => expect(container).toHaveTextContent("Νίκος"));
    expect(problems).toEqual([]);
  });
});
