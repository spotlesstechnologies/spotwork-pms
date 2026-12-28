'use client';

import type { Schemas } from '@/shared/lib/api';
import { fullName, label, latestWorkingDay } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { PageHeader } from '@/shared/ui/primitives';
import { ReportDay, ReportPage, type ReportState } from '@/shared/work/reports';
import { everyPage, ExportButton } from './export';

export function Reports({ date = latestWorkingDay(), state }: { date?: string; state?: ReportState }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Daily Work Reports"
        description="Who has reported, what they need, and what is still to be reviewed."
        actions={
          <ExportButton
            name={`daily-reports-of-${date}`}
            head={['Name', 'Organisation', 'Day', 'Report', 'Late', 'Blockers']}
            rows={async () =>
              (await everyPage<Schemas['PersonDayDto']>('/daily-reports', { date, state, organisationId })).map((p) => [
                fullName(p.person),
                p.organisationName,
                date,
                p.report ? label(p.report.status) : 'Not sent',
                p.report ? (p.report.late ? 'Yes' : 'No') : '',
                p.report ? (p.report.hasBlockers ? 'Yes' : 'No') : '',
              ])
            }
          />
        }
      />
      <ReportDay date={date} state={state} href={(q) => `/reports?date=${q.date}${q.state ? `&state=${q.state}` : ''}`} />
    </>
  );
}

export const Report = ({ id }: { id: string }) => <ReportPage id={id} linked />;
