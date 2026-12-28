import type { Metadata } from 'next';
import { GoalPage } from '@/features/objective';

export const metadata: Metadata = { title: 'Goal' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GoalPage id={(await params).id} />;
}
