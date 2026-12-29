# Frontend

Keep App Router entry points in `app/`, screen components in `routes/`
and shared UI in `components/`. Use `lib/navigation.tsx` for routing.
See [Next.js guidance](../AGENTS.md) before writing code.

- A person's or genre's catalog page is addressed only through `personPageHref`
  and `genrePageHref` (`lib/browse.ts`): the route's canonical and the sitemap
  both use them, and `sitemap.test.ts` checks that they agree.
- The sitemap is all or nothing: any failed read or malformed row yields `/`
  alone, because a partial sitemap looks like a smaller catalog.
- Never read `localStorage` or `window` during render. Use
  `lib/useStoredState.ts`.
- No `metadata.title` or `generateMetadata` title; titles come from `PageTitle`.
  No `loading.tsx` or Suspense above pages.
- Keep the inline theme and font-size scripts in `app/layout.tsx` aligned
  with `lib/theme.ts` and `lib/fontSize.ts`.
- Update Greek and English together under `i18n/`. Use `useMessages()` on
  clients, `requestMessages()` on the server and `useCommon()` for shell
  and catalog copy. Bump the reader version in `web/public/sw.js` when
  changing `web/public/offline.{el,en}.js`.

## Focused tests

From the repository root run

```sh
(cd web && pnpm run test src/api/client.test.ts)
(cd web && pnpm run test:stories src/components/Snippet.stories.tsx)
```

Use the MSW handlers and providers in `test/`. For a lazy chunk in a story
or spec, first `await import()` the module named by `lazy()` so dev compilation
doesn't exhaust the default `findBy` timeout. Finish with
`make lint-web test-web` for type checks, lint, coverage and browser stories.
