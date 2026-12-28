'use client';

import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState } from '@/shared/ui/data';
import { PageHeader } from '@/shared/ui/primitives';
import { ProjectList } from '@/shared/work/project-list';
import { PortfolioTimeline, ViewSwitch } from '@/shared/work/timeline';
import { FavouriteButton } from './favourites';
import { NewProject } from '@/shared/work/new-project';
import { TemplatesPanel } from '@/shared/work/templates';

export type ProjectsView = 'all' | 'mine' | 'favourites' | 'timeline';
const VIEWS: { view: ProjectsView; name: string; href: string }[] = [
  { view: 'all', name: 'All', href: '/projects' },
  { view: 'mine', name: 'Mine', href: '/projects?view=mine' },
  { view: 'favourites', name: 'Favourites', href: '/projects?view=favourites' },
  { view: 'timeline', name: 'Timeline', href: '/projects?view=timeline' },
];
const ONLY = { all: undefined, mine: { mine: true }, favourites: { favourite: true } };
const EMPTY = { all: 'You are not in any open project here.', mine: 'You are not in any open project here.', favourites: 'You have no favourites here yet.' };

export function Projects({ view }: { view: ProjectsView }) {
  const organisationId = useOrganisationFilter();
  const mayCreate = useCan()('project.create');
  return (
    <>
      <PageHeader title="Projects" description="Projects you take part in or oversee." actions={<><ViewSwitch views={VIEWS} current={VIEWS.find((v) => v.view === view)!.name} />{mayCreate ? <NewProject /> : null}</>} />
      {view === 'timeline' ? <PortfolioTimeline organisationId={organisationId} href={(p) => `/projects/${p.id}?view=timeline`} /> : <ProjectList
        key={view}
        organisationId={organisationId}
        only={ONLY[view]}
        cards
        Mark={FavouriteButton}
        href={(p) => `/projects/${p.id}`}
        empty={
          <EmptyState title={EMPTY[view]}>
            {view === 'favourites' ? 'Use the star beside a project to keep it here and in the navigation.' : mayCreate ? 'Create one to get started.' : 'A project manager can add you to one.'}
          </EmptyState>
        }
      />}
      {view === 'timeline' ? null : <TemplatesPanel />}
    </>
  );
}

export function Roadmap() {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Roadmap" description="Open projects and their milestones, from start to finish." />
      <PortfolioTimeline organisationId={organisationId} href={(p) => `/projects/${p.id}?view=timeline`} />
    </>
  );
}
