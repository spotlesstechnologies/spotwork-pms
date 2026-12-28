'use client';

import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { groupCount, useTaskSummary } from '@/shared/work/summary';
import { PageHeader } from '@/shared/ui/primitives';
import { TaskList } from '@/shared/work/task-list';
import type { TaskState } from '@/shared/work/task-states';
import { ViewSwitch } from '@/shared/work/timeline';
import { NavCount } from '@/shared/shell/nav-count';
import { NewTaskButton } from './create';
import { BulkBar, SavedViews } from './task-tools';

export type TasksView = 'mine' | 'created' | 'watching' | 'all';
const VIEWS: Record<TasksView, { name: string; href: string; about: string }> = {
  mine: { name: 'Assigned to me', href: '/tasks', about: 'Work assigned to you in every project, soonest due first.' },
  created: { name: 'Created by me', href: '/tasks?view=created', about: 'Tasks you added, whoever they are assigned to.' },
  watching: { name: 'Watching', href: '/tasks?view=watching', about: 'Tasks you follow, whoever they are assigned to.' },
  all: { name: 'All', href: '/tasks?view=all', about: 'Every task in the projects you can see.' },
};

/** What is assigned to someone and not finished, beside the way to it. */
export function OpenTasksBadge({ collapsed }: { collapsed: boolean }) {
  const summary = useTaskSummary({ assigneeId: useMe().id }).data;
  return <NavCount n={summary ? summary.total - groupCount(summary, 'COMPLETED')! : 0} of="open" collapsed={collapsed} />;
}

export function MyTasks({ view, state }: { view: TasksView; state?: TaskState }) {
  const me = useMe();
  const organisationId = useOrganisationFilter();
  const whose = { mine: { assigneeId: me.id }, created: { creatorId: me.id }, watching: { watching: true }, all: {} }[view];
  return (
    <>
      <PageHeader title={view === 'all' ? 'Tasks' : 'My Work'} description={VIEWS[view].about} actions={<><ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} /><NewTaskButton /></>} />
      <TaskList key={`${view}|${state}`} scope={{ ...whose, organisationId }} initialState={state} caption={VIEWS[view].name} linked personal={view === 'mine'}
        views={(settings, apply) => <SavedViews list={view} settings={settings} apply={apply} />}
        bulk={(tasks, choose) => <BulkBar tasks={tasks} choose={choose} />}
      />
    </>
  );
}
