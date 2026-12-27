'use client';

import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { PageHeader } from '@/shared/ui/primitives';
import { TaskList } from '@/shared/work/task-list';
import type { TaskState } from '@/shared/work/task-states';
import { ViewSwitch } from '@/shared/work/timeline';

export type TasksView = 'mine' | 'created' | 'watching' | 'all';
const VIEWS: Record<TasksView, { name: string; href: string; about: string }> = {
  mine: { name: 'Assigned to me', href: '/tasks', about: 'Work assigned to you in every project, soonest due first.' },
  created: { name: 'Created by me', href: '/tasks?view=created', about: 'Tasks you added, whoever they are assigned to.' },
  watching: { name: 'Watching', href: '/tasks?view=watching', about: 'Tasks you follow, whoever they are assigned to.' },
  all: { name: 'All', href: '/tasks?view=all', about: 'Every task in the projects you can see.' },
};

export function MyTasks({ view, state }: { view: TasksView; state?: TaskState }) {
  const me = useMe();
  const organisationId = useOrganisationFilter();
  const whose = { mine: { assigneeId: me.id }, created: { creatorId: me.id }, watching: { watching: true }, all: {} }[view];
  return (
    <>
      <PageHeader title="My work" description={VIEWS[view].about} actions={<ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />} />
      <TaskList key={`${view}|${state}`} scope={{ ...whose, organisationId }} initialState={state} caption={VIEWS[view].name} linked personal={view === 'mine'} />
    </>
  );
}
