import type { Metadata } from 'next';
import { WhiteboardPage } from '@/features/whiteboard/page';

export const metadata: Metadata = { title: 'Whiteboard' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WhiteboardPage key={id} id={id} />;
}
