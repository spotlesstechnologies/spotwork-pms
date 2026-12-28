import type { Metadata } from 'next';
import { MyHrCase } from '@/features/my-hr-cases';

export const metadata: Metadata = { title: 'Talk to HR' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MyHrCase id={(await params).id} />;
}
