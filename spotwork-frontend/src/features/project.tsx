'use client';

import Link from 'next/link';
import { cn } from '@/shared/lib/cn';
import { label } from '@/shared/lib/format';
import { useVisit } from '@/shared/lib/recent';
import { QueryView } from '@/shared/ui/data';
import { Badge, Notice, OrgName, PageHeader, statusTone } from '@/shared/ui/primitives';
import { TaskList } from '@/shared/work/task-list';
import type { TaskState } from '@/shared/work/task-states';
import { ProjectAutomations } from '@/shared/work/automations';
import { Board } from '@/shared/work/board';
import { AskAbout } from './assistant/assistant';
import { Budget } from './budget';
import { Calendar } from '@/shared/work/calendar';
import { FavouriteButton } from './favourites';
import { Goals } from './goals';
import { ProjectPages } from './knowledge';
import { Milestones } from './milestones';
import { ProjectAbout } from './project-about';
import { Risks } from '@/shared/work/project-risks';
import { Sprints } from './sprints';
import { FileList } from './documents';
import { ProjectDiscussion } from './project-discussion';
import { ProjectOverview } from './project-overview';
import { NewTask } from '@/shared/work/task-form';
import { useProject } from '@/shared/work/use-project';
import { BulkBar, SavedViews } from './task-tools';
import { Timeline } from './timeline';
import { ProjectBoards } from './whiteboards';
import { Workflow } from './workflow';

const VIEWS = ['overview', 'board', 'list', 'sprints', 'calendar', 'timeline', 'milestones', 'goals', 'risks', 'budget', 'files', 'pages', 'discussion', 'automations', 'about'] as const;
type View = (typeof VIEWS)[number];
const NAMES: Record<View, string> = { overview: 'Overview', files: 'Files', pages: 'Pages and whiteboards', discussion: 'Discussion', automations: 'Automations', board: 'Board', list: 'List', sprints: 'Sprints', calendar: 'Calendar', timeline: 'Timeline', milestones: 'Milestones', goals: 'Epics and releases', risks: 'Risks', budget: 'Budget', about: 'About and people' };

/** Brings the open view into sight, where not all of them fit beside each other. */
function showTab(tab: HTMLElement | null) {
  const bar = tab?.closest('nav');
  if (tab && bar) bar.scrollLeft += tab.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - tab.clientWidth) / 2;
}

export function Project({ id, state, view: requested, milestoneId, sprintId, epicId, releaseId }: {
  id: string;
  view?: string;
  /** Which tasks the list starts with. */
  state?: TaskState;
  milestoneId?: string;
  sprintId?: string;
  epicId?: string;
  releaseId?: string;
}) {
  // Reached from About, which stays marked as the current view.
  const workflow = requested === 'workflow';
  const project = useProject(id);
  useVisit(`/projects/${id}`, project.data?.name);
  const views = VIEWS.filter((v) => v !== 'budget' || project.data?.canManage);
  const view = workflow ? 'about' : (views.find((v) => v === requested) ?? 'board');
  return (
    <>
      <Link href="/projects" className="mb-4 inline-block text-sm font-medium text-primary underline">
        All projects
      </Link>
      <QueryView query={project}>
        {(p) => (
          <>
            <PageHeader
              title={p.name}
              description={
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>{p.key}</span>
                  <OrgName org={p.organisation} />
                  <span>{label(p.status)}</span>
                  <Badge tone={statusTone(p.health)}>{label(p.health)}</Badge>
                </span>
              }
              actions={<><AskAbout about={{ kind: 'PROJECT', id: p.id }} /><FavouriteButton project={p} />{p.canContribute ? <NewTask project={p} /> : null}</>}
            />
            {p.archived ? (
              <div className="mb-5">
                <Notice>This project is archived. It can be read but not changed.</Notice>
              </div>
            ) : null}
            <nav aria-label="Project views" className="mb-5 overflow-x-auto border-b border-line">
              <ul className="flex gap-6">
                {views.map((v) => (
                  <li key={v} ref={v === view ? showTab : undefined}>
                    <Link
                      href={`/projects/${id}?view=${v}`}
                      aria-current={v === view ? 'page' : undefined}
                      className={cn(
                        'block border-b-2 py-2.5 whitespace-nowrap -outline-offset-2!',
                        v === view ? 'border-primary font-semibold' : 'border-transparent text-muted hover:text-ink',
                      )}
                    >
                      {NAMES[v]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {view === 'overview' ? <ProjectOverview project={p} /> : null}
            {view === 'files' ? <FileList projectId={id} /> : null}
            {view === 'pages' ? (
              <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
                <ProjectPages project={p} />
                <ProjectBoards project={p} />
              </div>
            ) : null}
            {view === 'discussion' ? <ProjectDiscussion project={p} /> : null}
            {view === 'board' ? <Board key={sprintId} project={p} sprintId={p.sprints.find((s) => s.id === sprintId)?.id} /> : null}
            {view === 'list' ? (
              <TaskList
                key={[milestoneId, epicId, releaseId, state].join()}
                scope={{ projectId: id }}
                caption="Tasks"
                linked
                hideProject
                plan={p}
                initialState={state ?? (milestoneId || epicId || releaseId ? '' : 'OPEN')}
                views={(settings, apply) => <SavedViews projectId={id} settings={settings} apply={apply} />}
                bulk={p.canContribute ? (tasks, choose) => <BulkBar tasks={tasks} choose={choose} /> : undefined}
                // An address for something since deleted shows every task instead.
                initial={{
                  milestoneId: p.milestones.find((m) => m.id === milestoneId)?.id ?? '',
                  epicId: p.epics.find((e) => e.id === epicId)?.id ?? '',
                  releaseId: p.releases.find((r) => r.id === releaseId)?.id ?? '',
                }}
              />
            ) : null}
            {view === 'sprints' ? <Sprints project={p} sprintId={sprintId} /> : null}
            {view === 'calendar' ? <Calendar projectId={id} /> : null}
            {view === 'timeline' ? <Timeline project={p} /> : null}
            {view === 'milestones' ? <Milestones project={p} /> : null}
            {view === 'goals' ? <Goals project={p} /> : null}
            {view === 'risks' ? <Risks project={p} /> : null}
            {view === 'automations' ? <ProjectAutomations project={p} /> : null}
            {view === 'budget' ? <Budget project={p} /> : null}
            {view === 'about' ? workflow ? <Workflow project={p} /> : <ProjectAbout project={p} /> : null}
          </>
        )}
      </QueryView>
    </>
  );
}
