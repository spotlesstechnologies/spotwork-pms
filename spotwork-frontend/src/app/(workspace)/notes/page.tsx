import type { Metadata } from 'next';
import { NOTE_VIEWS } from '@/features/note-views';
import { Notes } from '@/features/notes';

export const metadata: Metadata = { title: 'My notes' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Notes view={NOTE_VIEWS.find((v) => v === view) ?? 'mine'} />;
}
