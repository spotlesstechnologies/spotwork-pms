'use client';

import { latestWorkingDay } from '@/shared/lib/format';
import { PageHeader } from '@/shared/ui/primitives';
import { ReportDay, ReportPage, type ReportState } from '@/shared/work/reports';

export function Reports({ date = latestWorkingDay(), state }: { date?: string; state?: ReportState }) {
  return (
    <>
      <PageHeader title="Daily reports" description="Who has reported, what they need, and what is still to be reviewed." />
      <ReportDay date={date} state={state} href={(q) => `/reports?date=${q.date}${q.state ? `&state=${q.state}` : ''}`} />
    </>
  );
}

export const Report = ({ id }: { id: string }) => <ReportPage id={id} />;
