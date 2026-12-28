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
  /** Gives up when it says so. */
  signal?: AbortSignal;
  /** Still arrives when the page closes. */
  keepalive?: boolean;
}

/** For the live connection, which signs in with the same token as any request. */
export const apiOrigin = () => new URL(baseUrl).origin;
export async function currentToken(renewed = false): Promise<string> {
  if (renewed) accessToken = null;
  if (!accessToken) await refresh();
  return accessToken ?? '';
}

export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  return options.anonymous ? send<T>(path, options) : signedIn(() => send<T>(path, options));
}

/** Once more with a new token, when the first has run out. */
async function signedIn<T>(work: () => Promise<T>): Promise<T> {
  if (!accessToken) await refresh();
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    accessToken = null;
    await refresh();
    return work();
  }
}

/** The contents of a file. Its address alone opens nothing, so it cannot be used as a link. */
export const download = (path: string, options: Options = {}): Promise<Blob> => signedIn(async () => (await request(path, options)).blob());

/** An answer that is read while it is still being written. */
export const stream = (path: string, options: Options): Promise<Response> => signedIn(() => request(path, options));

/** Sends a file, telling how far it is from 0 to 1. Only XMLHttpRequest knows that. */
export const upload = <T>(path: string, file: Blob, onProgress: (part: number) => void, signal: AbortSignal): Promise<T> =>
  signedIn(
    () =>
      new Promise<T>((done, failed) => {
        const x = new XMLHttpRequest();
        x.open('POST', baseUrl + path);
        x.withCredentials = true;
        x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.setRequestHeader('Authorization', `Bearer ${accessToken}`);
        x.upload.onprogress = (e) => onProgress(e.total ? e.loaded / e.total : 0);
        x.onload = () => (x.status < 300 ? done(parse(x.responseText) as T) : failed(refusal(x.status, x.responseText)));
        x.onerror = () => failed(unreachable());
        x.onabort = () => failed(new DOMException('Stopped', 'AbortError'));
        signal.addEventListener('abort', () => x.abort());
        x.send(file);
      }),
  );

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

async function send<T>(path: string, options: Options): Promise<T> {
  const text = await (await request(path, options)).text();
  return (text ? parse(text) : undefined) as T;
}

const unreachable = () => new ApiError(0, 'UNREACHABLE', 'SpotWork could not be reached. Check your connection and try again.');
function refusal(status: number, text: string) {
  const data = parse(text) as Partial<{ code: string; message: string; details: string[] }> | undefined;
  return new ApiError(status, data?.code ?? 'ERROR', data?.message ?? 'Something went wrong. Try again.', data?.details);
}

async function request(path: string, { method = 'GET', body, query, signal, keepalive }: Options): Promise<Response> {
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
      signal,
      keepalive,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw unreachable();
  }
  if (!response.ok) throw refusal(response.status, await response.text());
  return response;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
