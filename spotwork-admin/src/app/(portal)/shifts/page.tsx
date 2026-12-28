import type { Metadata } from 'next';
import { PageHeader } from '@/shared/ui/primitives';
import { MyShifts, ShiftPlan } from '@/shared/work/shifts';

export const metadata: Metadata = { title: 'Shift planning' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { day } = await searchParams;
  const chosen = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
  return (
    <>
      <PageHeader title="Shift planning" description="Who works when, for the people you look after. They see it once you publish." />
      <div className="grid grid-cols-1 gap-5">
        <ShiftPlan key={chosen} day={chosen} />
        <MyShifts quiet />
      </div>
    </>
  );
}
