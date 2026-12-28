import type { Metadata } from 'next';
import { KnowledgeSpace } from '@/features/knowledge-space';

export const metadata: Metadata = { title: 'Knowledge space' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <KnowledgeSpace key={id} id={id} />;
}
