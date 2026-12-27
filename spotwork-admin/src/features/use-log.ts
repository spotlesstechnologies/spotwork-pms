'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/shared/lib/api';

/** Pages through a newest-first log. */
export function useLog<T>(path: string, query: Record<string, string | boolean | undefined> = {}) {
  return useInfiniteQuery({
    queryKey: [path, query],
    queryFn: ({ pageParam }) => api<{ items: T[]; nextCursor: string | null }>(path, { query: { ...query, cursor: pageParam } }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor,
    select: (data) => data.pages.flatMap((p) => p.items),
  });
}
