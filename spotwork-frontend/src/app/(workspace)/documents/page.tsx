import type { Metadata } from 'next';
import { Documents } from '@/features/documents';
import { Library } from '@/features/library';

export const metadata: Metadata = { title: 'Documents' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, kind, place, folder } = await searchParams;
  if (view !== 'library') return <Documents />;
  const text = (v: typeof folder) => (typeof v === 'string' ? v : undefined);
  return <Library kind={text(kind)} place={text(place)} folder={text(folder)} />;
}
