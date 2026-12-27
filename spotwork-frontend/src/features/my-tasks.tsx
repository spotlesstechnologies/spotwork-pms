'use client';

import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { PageHeader } from '@/shared/ui/primitives';
import { TaskList } from '@/shared/work/task-list';
import { ViewSwitch } from '@/shared/work/timeline';

const VIEWS = [{ name: 'Assigned to me', href: '/tasks' }, { name: 'Watching', href: '/tasks?view=watching' }];

export function MyTasks({ watching }: { watching?: boolean }) {
  const me = useMe();
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader
        title="My tasks"
        description={watching ? 'Tasks you follow, whoever they are assigned to.' : 'Work assigned to you in every project, soonest due first.'}
        actions={<ViewSwitch views={VIEWS} current={watching ? 'Watching' : 'Assigned to me'} />}
      />
      {watching ? (
        <TaskList key="watching" scope={{ watching: true, organisationId }} caption="Tasks you watch" linked />
      ) : (
        <TaskList key="mine" scope={{ assigneeId: me.id, organisationId }} caption="My tasks" linked personal />
      )}
    </>
  );
}
