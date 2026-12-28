import { useEffect, useState } from 'react';
import { createStore, type StoreApi, useStore } from 'zustand';
import { ApiError } from '@/shared/lib/api';

export interface Saving {
  state: 'saved' | 'waiting' | 'saving' | 'failed' | 'conflict';
  /** The version of what is stored, as far as this browser knows. */
  version: number;
  error: unknown;
}
export interface Saver<T extends object> {
  status: StoreApi<Saving>;
  change: (part: Partial<T>) => void;
  /** Sends what is waiting now. True when everything is stored. */
  flush: () => Promise<boolean>;
}

/**
 * Stores what is being written a moment after the writer pauses, one request at
 * a time. When someone else changed it first, it stops and keeps what was written.
 */
export function createSaver<T extends object>(version: number, send: (version: number, changes: Partial<T>) => Promise<{ version: number }>, pause = 1000): Saver<T> {
  const status = createStore<Saving>(() => ({ state: 'saved', version, error: null }));
  let waiting: Partial<T> | null = null;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function work() {
    while (waiting) {
      const changes = waiting;
      waiting = null;
      status.setState({ state: 'saving', error: null });
      try {
        const stored = await send(status.getState().version, changes);
        status.setState({ version: stored.version });
      } catch (error) {
        // Whatever was written meanwhile is newer.
        waiting = { ...changes, ...(waiting as Partial<T> | null) };
        status.setState({ state: error instanceof ApiError && error.code === 'CHANGED_MEANWHILE' ? 'conflict' : 'failed', error });
        return;
      }
    }
    status.setState({ state: 'saved' });
  }
  const flush = async () => {
    clearTimeout(timer);
    if (status.getState().state === 'conflict') return false;
    running ??= work().finally(() => (running = null));
    await running;
    return status.getState().state === 'saved';
  };
  return {
    status,
    flush,
    change: (part) => {
      waiting = { ...waiting, ...part };
      if (status.getState().state === 'conflict') return;
      if (!running) status.setState({ state: 'waiting' });
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), pause);
    },
  };
}

/** For as long as the page is open. Whatever is left is sent when it is left. */
export function useSaver<T extends object>(version: number, send: (version: number, changes: Partial<T>) => Promise<{ version: number }>) {
  const [saver] = useState(() => createSaver<T>(version, send));
  const status = useStore(saver.status);
  useEffect(() => {
    const stay = (e: BeforeUnloadEvent) => {
      if (saver.status.getState().state === 'saved') return;
      void saver.flush();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', stay);
    return () => {
      window.removeEventListener('beforeunload', stay);
      if (saver.status.getState().state !== 'saved') void saver.flush();
    };
  }, [saver]);
  return { ...saver, ...status };
}
