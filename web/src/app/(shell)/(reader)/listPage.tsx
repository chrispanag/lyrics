import type { Metadata } from "next";
import {
  type DehydratedState,
  HydrationBoundary,
  QueryClient,
  dehydrate,
} from "@tanstack/react-query";
import { cache } from "react";

import { ApiError, apiFetch } from "@/api/client";
import { keys } from "@/api/hooks";
import { requestMessages } from "@/i18n/server";
import { listJsonLd } from "@/lib/jsonLd";
import { listHref, NOTES_LIST_ID } from "@/lib/listContext";
import { OG_BASE, SITE_ORIGIN } from "@/lib/site";
import type { SongList } from "@/lib/types";
import { ListDetailPage } from "@/routes/ListDetailPage";
import { SongsPane } from "@/routes/SongsPane";

type ServerList = SongList | "hidden" | null;

const READ_TIMEOUT_MS = 5_000;

const loadList = cache(async (id: string): Promise<ServerList> => {
  if (id === NOTES_LIST_ID) return "hidden";
  try {
    const list = await apiFetch<SongList>(`/api/v1/lists/${encodeURIComponent(id)}`, {
      anonymous: true,
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    return (list.songs ?? []).some((song) => !song.slug) ? null : list;
  } catch (caught) {
    const refused =
      caught instanceof ApiError && (caught.code === "not_found" || caught.code === "bad_request");
    return refused ? "hidden" : null;
  }
});

function cacheEntry(id: string, list: SongList): DehydratedState {
  const client = new QueryClient();
  client.setQueryData(keys.list(id), list);
  return dehydrate(client);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ listId: string }>;
}): Promise<Metadata> {
  const { listId } = await params;
  const list = await loadList(listId);
  if (list === "hidden") return { robots: { index: false } };
  if (!list) return {};

  const t = await requestMessages();
  const description = t.listDescription(t.songCount(list.item_count), list.description);
  const path = listHref(list.id);

  return {
    description,
    alternates: { canonical: path },
    openGraph: {
      ...OG_BASE,
      type: "website",
      url: path,
      title: list.name,
      description,
    },
  };
}

export default async function ListPage({ params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params;
  const read = await loadList(listId);
  const list = read === "hidden" ? null : read;

  return (
    <>
      {list && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: listJsonLd(list, SITE_ORIGIN) }}
        />
      )}
      <HydrationBoundary state={list ? cacheEntry(listId, list) : undefined}>
        <SongsPane list={<ListDetailPage />} />
      </HydrationBoundary>
    </>
  );
}
