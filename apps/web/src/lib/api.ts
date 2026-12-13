'use client';

import { t } from '@/i18n';

/** Error from the API, with the message the API produced (already user-readable). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Machine-readable reason from the API, e.g. CUTOFF_PASSED or SKIP_LIMIT */
    readonly code?: string,
  ) {
    super(message);
  }
}

function codeOf(body: unknown): string | undefined {
  return body && typeof body === 'object' && typeof (body as { code?: unknown }).code === 'string'
    ? (body as { code: string }).code
    : undefined;
}

function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const b = body as { message?: unknown; errors?: { message?: string }[] };
    if (Array.isArray(b.errors) && b.errors[0]?.message) return b.errors[0].message;
    if (typeof b.message === 'string') return b.message;
  }
  return status >= 500 ? t('common.error') : `Request failed (${status})`;
}

async function send(url: string, method: string, body: unknown): Promise<Response> {
  try {
    return await fetch(url, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'x-w2m-csrf': '1' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, t('common.offline'));
  }
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  if (!res.ok) throw new ApiError(res.status, messageOf(body, res.status), codeOf(body));
  return body as T;
}

/** Calls the API through the same-origin gateway (/api/v1/...), which attaches the session. */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await send(`/api/v1${path}`, init.method ?? 'GET', init.body);
  if (res.status === 401) {
    // Full reload on purpose: drops every cached query from the ended session.
    const next = window.location.pathname + window.location.search;
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    throw new ApiError(401, 'Your session has ended. Please sign in again.');
  }
  return parse<T>(res);
}

/** Login and logout routes of this site (they set and clear the session cookies). */
export async function authPost<T>(path: string, body?: unknown): Promise<T> {
  return parse<T>(await send(`/api/auth${path}`, 'POST', body));
}
