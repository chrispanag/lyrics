import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch, toQuery } from "./client";
import { keys, uniqueById } from "./hooks";
import type { ListResponse, User } from "@/lib/types";

export function useUsers(query: string, role: string) {
  return useInfiniteQuery({
    queryKey: keys.users(query, role),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      apiFetch<ListResponse<User>>(
        `/api/v1/admin/users${toQuery({ q: query, role, limit: 50, offset: pageParam })}`,
        { signal },
      ),
    getNextPageParam: (last) => {
      const next = last.meta.offset + last.data.length;
      return last.data.length > 0 && next < last.meta.total ? next : undefined;
    },
    select: (data) => ({
      users: uniqueById(data.pages.flatMap((page) => page.data)),
      total: data.pages.at(-1)?.meta.total ?? 0,
    }),
  });
}

export function useSetUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiFetch<User>(`/api/v1/admin/users/${id}/role`, { method: "PATCH", body: { role } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateProfile() {
  return useMutation({
    mutationFn: (input: { display_name: string | null }) =>
      apiFetch<User>("/api/v1/me", { method: "PATCH", body: input }),
  });
}

/**
 * Stores a profile picture, replacing any previous one. Answers with the
 * updated user. Unsettles `["users"]`, whose cached `avatar_updated_at` is
 * what `Avatar` decides from.
 */
export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (image: Blob) =>
      apiFetch<User>("/api/v1/me/avatar", { method: "POST", body: image }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useRemoveAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<User>("/api/v1/me/avatar", { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}
