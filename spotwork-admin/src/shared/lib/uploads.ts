import { create } from 'zustand';
import { api, ApiError, type Schemas, upload } from './api';
import { formatSize, plural } from './format';

export type StoredFile = Schemas['FileDto'];
export interface Upload {
  id: string;
  file: File;
  /** For a voice note. */
  seconds?: number;
  /** From 0 to 1. */
  progress: number;
  done: StoredFile | null;
  error: string;
  /** Sending it again could work. */
  retry: boolean;
}

/** Files on their way, under the name of the form they belong to. Kept while moving between screens. */
export const useUploads = create<Record<string, Upload[]>>(() => ({}));

const NONE: Upload[] = [];
export function useUploadsOf(key: string) {
  const items = useUploads((s) => s[key] ?? NONE);
  return { items, ready: items.flatMap((u) => u.done ?? []), busy: items.some((u) => !u.done && !u.error) };
}

const change = (key: string, work: (items: Upload[]) => Upload[]) => useUploads.setState((s) => ({ [key]: work(s[key] ?? NONE) }));
const update = (key: string, id: string, part: Partial<Upload>) => change(key, (items) => items.map((u) => (u.id === id ? { ...u, ...part } : u)));
const running = new Map<string, AbortController>();

export function removeUpload(key: string, id: string) {
  running.get(id)?.abort();
  change(key, (items) => items.filter((u) => u.id !== id));
}
/** After these files have been used. Those that failed stay, so that nobody thinks they went along. */
export const clearUploads = (key: string, used: StoredFile[]) => change(key, (items) => items.filter((u) => !used.some((f) => f.id === u.done?.id)));

let limits: Promise<number> | null = null;
const maxBytes = () =>
  (limits ??= api<Schemas['FileLimitsDto']>('/files/limits').then((l) => l.maxBytes)).catch((e: unknown) => {
    limits = null;
    throw e;
  });

/** Sends files one after another, and returns when each has arrived or failed. */
export async function addFiles(key: string, files: File[], { most, seconds }: { most: number; seconds?: number }): Promise<void> {
  const room = most - (useUploads.getState()[key] ?? NONE).length;
  const items = files.map(
    (file, i): Upload => ({
      id: crypto.randomUUID(),
      file,
      seconds,
      progress: 0,
      done: null,
      error: i < room ? '' : `Only ${plural(most, 'file')} fit here.`,
      retry: false,
    }),
  );
  change(key, (known) => [...known, ...items]);
  for (const item of items.slice(0, Math.max(0, room))) await sendUpload(key, item);
}

export async function sendUpload(key: string, item: Upload): Promise<void> {
  const still = () => useUploads.getState()[key]?.some((u) => u.id === item.id);
  if (!still()) return;
  update(key, item.id, { error: '', progress: 0 });
  const control = new AbortController();
  running.set(item.id, control);
  try {
    const max = await maxBytes();
    if (item.file.size > max) throw new ApiError(413, 'FILE_TOO_LARGE', `Files can be up to ${formatSize(max)}.`);
    const query = new URLSearchParams({ name: item.file.name, ...(item.seconds ? { seconds: String(item.seconds) } : {}) });
    const done = await upload<StoredFile>(`/files?${query}`, item.file, (progress) => update(key, item.id, { progress }), control.signal);
    update(key, item.id, { done, progress: 1 });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0;
    update(key, item.id, { error: error instanceof Error ? error.message : 'It could not be sent.', retry: status === 0 || status === 429 || status >= 500 });
  } finally {
    running.delete(item.id);
  }
}
