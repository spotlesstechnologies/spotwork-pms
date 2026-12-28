import type { Metadata } from 'next';
import { BOARD_VIEWS } from '@/features/note-views';
import { Whiteboards } from '@/features/whiteboards';

export const metadata: Metadata = { title: 'Whiteboards' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Whiteboards view={BOARD_VIEWS.find((v) => v === view) ?? 'mine'} />;
}
