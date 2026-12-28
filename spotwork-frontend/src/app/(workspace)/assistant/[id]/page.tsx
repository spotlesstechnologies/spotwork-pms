import type { Metadata } from 'next';
import { Assistant } from '@/features/assistant/assistant';

export const metadata: Metadata = { title: 'SpotWork AI' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Assistant key={id} id={id} />;
}
