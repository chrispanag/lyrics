import type { Messages } from "@/i18n/messages";
import type { ApiErrorBody } from "@/lib/types";

const LOCAL_API = "http://localhost:8080";

const API_BASE =
  typeof window === "undefined"
    ? process.env.API_ORIGIN?.trim().replace(/\/+$/, "") ||
      (process.env.NODE_ENV === "production" ? "http://api" : LOCAL_API)
    : (process.env.NEXT_PUBLIC_API_BASE_URL ??
      (process.env.NODE_ENV !== "production" ? LOCAL_API : ""));

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, string>;

  constructor(status: number, code: string, message: string, details?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details ?? {};
  }

  get isValidation(): boolean {
    return this.status === 422 || this.status === 400;
  }
}

export function isNotFound(caught: unknown): boolean {
  return caught instanceof ApiError && caught.status === 404 && caught.code === "not_found";
}

export const READ_BUDGET_MS = 3000;

export function guestRead() {
  return { anonymous: true, signal: AbortSignal.timeout(READ_BUDGET_MS) } as const;
}

type TokenProvider = (forceRefresh?: boolean) => Promise<string | null>;

let getToken: TokenProvider = async () => null;
let onUnauthorized: (() => void) | null = null;

export function setTokenProvider(provider: TokenProvider): void {
  getToken = provider;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  anonymous?: boolean;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options, false);

  if (response.status === 401 && !options.anonymous) {
    const retried = await send(path, options, true);
    if (retried.status === 401) {
      onUnauthorized?.();
    }
    return handle<T>(retried);
  }

  return handle<T>(response);
}

async function send(
  path: string,
  options: RequestOptions,
  forceRefresh: boolean,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };

  if (!options.anonymous) {
    const token = await getToken(forceRefresh);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const payload = await payloadOf(options.body);
  if (payload) headers["Content-Type"] = payload.contentType;

  return fetch(apiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: payload?.body ?? null,
    signal: options.signal ?? null,
  });
}

async function payloadOf(body: unknown): Promise<{ body: BodyInit; contentType: string } | null> {
  if (body === undefined) return null;
  if (body instanceof Blob) {
    return {
      body: await body.arrayBuffer(),
      contentType: body.type || "application/octet-stream",
    };
  }
  return { body: JSON.stringify(body), contentType: "application/json" };
}

async function handle<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as ApiErrorBody | null;
    throw new ApiError(
      response.status,
      body?.error?.code ?? "unknown_error",
      body?.error?.message ?? `Request failed with status ${response.status}.`,
      body?.error?.details,
    );
  }

  return payload as T;
}

export function errorMessage(t: Messages, caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? t.apiError(caught.message, fallback) : fallback;
}

export function errorDetails(t: Messages, caught: unknown): Record<string, string> {
  if (!(caught instanceof ApiError)) return {};
  return Object.fromEntries(
    Object.entries(caught.details).map(([field, message]) => [
      field,
      t.apiError(message, field === "password" ? t.passwordRejected : t.invalidField),
    ]),
  );
}

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < 2;
}

export function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
