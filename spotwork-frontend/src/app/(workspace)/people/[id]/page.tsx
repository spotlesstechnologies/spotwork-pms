import type { Metadata } from 'next';
import { Person } from '@/features/person';

export const metadata: Metadata = { title: 'Profile' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Person id={(await params).id} />;
}
