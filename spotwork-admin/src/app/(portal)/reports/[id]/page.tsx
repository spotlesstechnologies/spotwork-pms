import type { Metadata } from 'next';
import Link from 'next/link';
import { Report } from '@/features/reports';

export const metadata: Metadata = { title: 'Daily report' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <Link href="/reports" className="mb-4 inline-block text-sm font-medium text-primary underline">
        Daily reports
      </Link>
      <Report id={(await params).id} />
    </>
  );
}
