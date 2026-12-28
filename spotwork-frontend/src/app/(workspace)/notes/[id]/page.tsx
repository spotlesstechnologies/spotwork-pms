import type { Metadata } from 'next';
import { NotePage } from '@/features/note';

export const metadata: Metadata = { title: 'Note' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NotePage key={id} id={id} />;
}
