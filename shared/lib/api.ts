import type { components } from './api-schema';

export type Schemas = components['schemas'];
export type ClientApp = Schemas['ClientApp'];

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

let baseUrl = '';
let client: ClientApp = 'WORKSPACE';
let onSessionEnd = () => {};
/** Held in memory only, where a stored-script attack cannot collect it later. */
let accessToken: string | null = null;
let refreshing: Promise<void> | null = null;

export function configureApi(options: { apiUrl: string; client: ClientApp; onSessionEnd: () => void }) {
  baseUrl = `${options.apiUrl}/api/v1`;
  client = options.client;
  onSessionEnd = options.onSessionEnd;
}

export const currentClient = () => client;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: object;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Sign-in and emailed-link routes, which must not trigger a token refresh. */
  anonymous?: boolean;
}

/** For the live connection, which signs in with the same token as any request. */
export const apiOrigin = () => new URL(baseUrl).origin;
export async function currentToken(renewed = false): Promise<string> {
  if (renewed) accessToken = null;
  if (!accessToken) await refresh();
  return accessToken ?? '';
}

export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  if (options.anonymous) return send<T>(path, options);
  if (!accessToken) await refresh();
  try {
    return await send<T>(path, options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    accessToken = null;
    await refresh();
    return send<T>(path, options);
  }
}

/** One refresh at a time, however many requests are waiting for it. */
function refresh(): Promise<void> {
  refreshing ??= renew().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function renew(attempt = 0): Promise<void> {
  try {
    const result = await send<Schemas['AccessTokenDto']>('/auth/refresh', { method: 'POST', body: { client } });
    accessToken = result.accessToken;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'REFRESH_RACE' && attempt < 3) {
      // Another tab has just stored a newer cookie; use that one.
      await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      return renew(attempt + 1);
    }
    if (error instanceof ApiError && error.status === 401) onSessionEnd();
    throw error;
  }
}

async function send<T>(path: string, { method = 'GET', body, query }: Options): Promise<T> {
  const url = new URL(baseUrl + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'UNREACHABLE', 'SpotWork could not be reached. Check your connection and try again.');
  }
  const text = await response.text();
  const data = (text ? parse(text) : undefined) as Partial<{ code: string; message: string; details: string[] }> | undefined;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.code ?? 'ERROR',
      data?.message ?? 'Something went wrong. Try again.',
      data?.details,
    );
  }
  return data as T;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
