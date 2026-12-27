'use client';

import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { PageHeader } from '@/shared/ui/primitives';
import { TaskList } from '@/shared/work/task-list';

export function MyTasks() {
  const me = useMe();
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="My tasks" description="Work assigned to you in every project, soonest due first." />
      <TaskList scope={{ assigneeId: me.id, organisationId }} caption="My tasks" linked personal />
    </>
  );
}
