'use client';

import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api } from '@/shared/lib/api';
import { companyToday, plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { type Cell, csvOf } from './csv';

type Query = Record<string, string | number | boolean | undefined>;
/** Enough for any list a person will read, and it keeps the browser responsive. */
const MOST = 5000;

/** Every page of a list, one after another. */
export async function everyPage<T>(path: string, query: Query): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; rows.length < MOST; page++) {
    const { items, total } = await api<{ items: T[]; total: number }>(path, { query: { ...query, page, pageSize: 100 } });
    rows.push(...items);
    if (!items.length || rows.length >= total) break;
  }
  return rows;
}
/** The same for a log, newest first. */
export async function wholeLog<T>(path: string, query: Query): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = '';
  while (cursor !== null && rows.length < MOST) {
    const next: { items: T[]; nextCursor: string | null } = await api(path, { query: { ...query, cursor: cursor || undefined, limit: 100 } });
    rows.push(...next.items);
    cursor = next.nextCursor;
  }
  return rows;
}

/** A file for a spreadsheet, with what the API lets this person read. */
export function ExportButton({ name, label = 'Export', head, rows }: { name: string; label?: string; head: string[]; rows: () => Promise<Cell[][]> }) {
  const save = useMutation({
    mutationFn: rows,
    onSuccess: (all) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csvOf([head, ...all])], { type: 'text/csv' }));
      link.download = `${name}-${companyToday()}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      toast(all.length >= MOST ? `Only the first ${plural(MOST, 'row')} fit in the file` : `${plural(all.length, 'row')} saved`);
    },
    onError: () => toast('The file could not be made. Try again.'),
  });
  return (
    <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate()}>
      <Download aria-hidden /> {label}
    </Button>
  );
}
