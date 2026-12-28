import type { Metadata } from 'next';
import { GoalPage } from '@/shared/work/goal';

export const metadata: Metadata = { title: 'Objective' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GoalPage id={(await params).id} back={{ name: 'Performance & KPIs', href: '/goals' }} />;
}
