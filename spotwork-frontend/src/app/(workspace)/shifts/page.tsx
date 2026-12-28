import type { Metadata } from 'next';
import { PageHeader } from '@/shared/ui/primitives';
import { MyShifts, ShiftPlan } from '@/shared/work/shifts';
import { ViewSwitch } from '@/shared/work/timeline';

export const metadata: Metadata = { title: 'Shifts' };

const VIEWS = [{ name: 'My shifts', href: '/shifts' }, { name: 'Plan', href: '/shifts?view=plan' }];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, day } = await searchParams;
  const chosen = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
  const plan = view === 'plan';
  return (
    <>
      <PageHeader
        title="Shifts"
        description={plan ? 'For those who report to you, or whom you look after. They see it once you publish.' : 'When you work, and shifts that still need someone.'}
        actions={<ViewSwitch views={VIEWS} current={plan ? 'Plan' : 'My shifts'} />}
      />
      {plan ? <ShiftPlan key={chosen} day={chosen} /> : <MyShifts />}
    </>
  );
}
