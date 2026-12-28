import type { Metadata } from 'next';
import { Company } from '@/features/companies';

export const metadata: Metadata = { title: 'Company' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Company key={id} id={id} />;
}
