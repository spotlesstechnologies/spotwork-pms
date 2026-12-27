import type { Metadata } from 'next';
import { Employee } from '@/features/employee';

export const metadata: Metadata = { title: 'Employee' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Employee id={(await params).id} />;
}
