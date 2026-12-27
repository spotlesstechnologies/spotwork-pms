'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Select } from '@/shared/ui/form';
import { PageHeader, Panel } from '@/shared/ui/primitives';
import { ActivityItems, workActivity } from '@/shared/work/activity';

export function ActivityPage() {
  const me = useMe();
  const organisationId = useOrganisationFilter();
  const [mine, setMine] = useState(false);
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = `${organisationId}|${mine}`;
  const page = paging.key === key ? paging.page : 1;
  const activity = useQuery({ ...workActivity({ organisationId, assigneeId: mine ? me.id : undefined, page, pageSize: 25 }), placeholderData: keepPreviousData });
  return (
    <>
      <PageHeader
        title="Activity"
        description="What changed in the projects you can see, newest first."
        actions={
          <Select aria-label="Show" className="w-56" value={mine ? 'mine' : 'all'} onChange={(e) => setMine(e.target.value === 'mine')}>
            <option value="all">Every project I can see</option>
            <option value="mine">Tasks assigned to me</option>
          </Select>
        }
      />
      <Panel className="max-w-4xl">
        <QueryView query={activity} rows={8}>
          {(data) =>
            data.items.length ? (
              <>
                <ActivityItems items={data.items} linked />
                {/* Older changes are in the history of each task. */}
                <Pager {...data} total={Math.min(data.total, 20 * data.pageSize)} noun={['change', 'changes']} onPage={(n) => setPaging({ key, page: n })} />
              </>
            ) : (
              <EmptyState title="Nothing has happened yet." />
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}
