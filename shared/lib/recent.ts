'use client';

import { useEffect } from 'react';
import { create } from 'zustand';

export interface Visit {
  href: string;
  name: string;
}

const KEY = 'spotwork.recent';
const MOST = 5;

/** Kept for this tab only, since the names may be confidential and the computer may be shared. */
const useStore = create<{ visits: Visit[] }>(() => ({ visits: [] }));
const read = (): Visit[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Visit[];
  } catch {
    return [];
  }
};
const write = (visits: Visit[]) => {
  useStore.setState({ visits });
  try {
    sessionStorage.setItem(KEY, JSON.stringify(visits));
  } catch {
    // Without storage the list lasts until the next reload.
  }
};

export const forgetVisits = () => write([]);

export function useRecent(): Visit[] {
  useEffect(() => useStore.setState({ visits: read() }), []);
  return useStore((s) => s.visits);
}

/** Notes that someone opened this page, once its name is known. */
export function useVisit(href: string, name: string | undefined) {
  useEffect(() => {
    if (name) write([{ href, name }, ...read().filter((v) => v.href !== href)].slice(0, MOST));
  }, [href, name]);
}
