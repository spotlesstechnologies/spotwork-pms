import type { Metadata } from 'next';
import { HrCase } from '@/features/hr-cases';

export const metadata: Metadata = { title: 'HR case' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <HrCase id={(await params).id} />;
}
