import type { Metadata } from 'next';
import { PersonGoals } from '@/features/reviews';

export const metadata: Metadata = { title: 'Goals and reviews' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PersonGoals id={(await params).id} />;
}
