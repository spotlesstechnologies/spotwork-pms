import type { Metadata } from 'next';
import { LibraryDocument } from '@/features/library-document';

export const metadata: Metadata = { title: 'Document' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LibraryDocument key={id} id={id} />;
}
