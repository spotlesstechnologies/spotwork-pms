import type { Metadata } from 'next';
import { readAbout } from '@/features/assistant/about';
import { Assistant } from '@/features/assistant/assistant';

export const metadata: Metadata = { title: 'SpotWork AI' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Assistant about={readAbout((await searchParams).about)} />;
}
