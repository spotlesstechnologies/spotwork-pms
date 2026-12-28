import type { Metadata } from 'next';
import { KnowledgePage } from '@/features/knowledge-page';

export const metadata: Metadata = { title: 'Knowledge base' };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, { draft }] = await Promise.all([params, searchParams]);
  return <KnowledgePage key={`${id}${String(draft)}`} id={id} draft={draft === 'true'} />;
}
