import type { Metadata } from 'next';
import { TimePage } from '@/features/attendance';
import { TIME_VIEWS } from '@/features/workforce-views';

export const metadata: Metadata = { title: 'Attendance and timesheets' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, person, day } = await searchParams;
  return (
    <TimePage
      view={TIME_VIEWS.find((v) => v === view) ?? 'attendance'}
      personId={typeof person === 'string' ? person : undefined}
      day={typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined}
    />
  );
}
