'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Lock, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, plural } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, PageHeader, Panel } from '@/shared/ui/primitives';

export const PAGE_KINDS: Record<Schemas['WikiKind'], string> = {
  PAGE: 'Page',
  PROCEDURE: 'Procedure',
  POLICY: 'Policy',
  HANDBOOK: 'Handbook',
  TECHNICAL: 'Technical',
  TRAINING: 'Training',
  FAQ: 'Questions and answers',
};
export const linkStyle = 'font-medium text-primary underline-offset-2 hover:underline';

export const useRefreshKnowledge = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['knowledge'] });
};

type Hit = Schemas['WikiHitDto'];
const Hits = ({ items, label, draft }: { items: Hit[]; label: string; draft?: boolean }) => (
  <ul aria-label={label} className="divide-y divide-line">
    {items.map((h) => (
      <li key={h.id} className="px-5 py-3.5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href={`/knowledge/${h.id}${draft ? '?draft=true' : ''}`} className={linkStyle}>
            {h.title}
          </Link>
          {h.kind === 'PAGE' ? null : <Badge>{PAGE_KINDS[h.kind]}</Badge>}
        </p>
        {h.excerpt ? <p className="mt-1 line-clamp-2 break-words">{h.excerpt}</p> : null}
        <p className="mt-0.5 text-sm text-muted">
          {h.spaceName}
          {draft ? '' : `, published ${formatDate(h.publishedAt)}`}
        </p>
      </li>
    ))}
  </ul>
);

export function Knowledge() {
  const organisationId = useOrganisationFilter();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const key = `${term}|${kind}`;
  const page = paging.key === key ? paging.page : 1;
  const looking = Boolean(term || kind);
  const found = useQuery({
    queryKey: ['knowledge', 'search', { term, kind, page }],
    queryFn: () => api<Schemas['WikiHitPageDto']>('/knowledge/search', { query: { search: term, kind, page } }),
    placeholderData: keepPreviousData,
    enabled: looking,
  });
  const newest = useQuery({ queryKey: ['knowledge', 'search', 'newest'], queryFn: () => api<Schemas['WikiHitPageDto']>('/knowledge/search', { query: { pageSize: 6 } }) });
  const spaces = useQuery({ queryKey: ['knowledge', 'spaces', { organisationId }], queryFn: () => api<Schemas['WikiSpacePageDto']>('/knowledge/spaces', { query: { organisationId, pageSize: 100 } }) });
  const waiting = useQuery({ queryKey: ['knowledge', 'waiting'], queryFn: () => api<Schemas['WikiWaitingDto']>('/knowledge/waiting') });
  return (
    <>
      <PageHeader title="Knowledge base" description="Procedures, policies, guides and answers, kept by the people who know." actions={<NewSpace />} />
      <Panel className="mb-5">
        <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Find">
            <Input type="search" maxLength={100} placeholder="Words in a title or a page" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <Field label="Kind">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All</option>
              {Object.entries(PAGE_KINDS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {looking ? (
          <div className="border-t border-line">
            <QueryView query={found} rows={3}>
              {(data) =>
                data.items.length ? (
                  <>
                    <Hits items={data.items} label="Pages found" />
                    <Pager {...data} noun={['page', 'pages']} onPage={(p) => setPaging({ key, page: p })} />
                  </>
                ) : (
                  <EmptyState title="No page matches.">Try fewer or other words.</EmptyState>
                )
              }
            </QueryView>
          </div>
        ) : null}
      </Panel>
      {waiting.data?.items.length ? (
        <Panel title="Waiting for you to publish" note={plural(waiting.data.total, 'page')} className="mb-5">
          <Hits items={waiting.data.items} label="Waiting for you to publish" draft />
        </Panel>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Spaces" icon={BookOpen}>
          <QueryView query={spaces}>
            {({ items }) =>
              items.length ? (
                <SpaceList items={items} />
              ) : (
                <EmptyState title="No spaces yet.">A space holds the pages of a company, a department or a project.</EmptyState>
              )
            }
          </QueryView>
        </Panel>
        <Panel title="Newly published">
          <QueryView query={newest} rows={3}>
            {({ items }) => (items.length ? <Hits items={items} label="Newly published" /> : <EmptyState title="Nothing has been published yet." />)}
          </QueryView>
        </Panel>
      </div>
    </>
  );
}

/** For whoever looks after the knowledge of a place, or for the managers of a project. */
function NewSpace({ project }: { project?: { id: string; name: string } }) {
  const can = useCan()('knowledge.manage');
  const router = useRouter();
  const refresh = useRefreshKnowledge();
  const chosen = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const [organisationId, setOrganisationId] = useState('');
  const company = organisationId || chosen || organisations.find((o) => !o.parentId)?.id || '';
  const departments = useQuery({ queryKey: ['departments'], queryFn: () => api<Schemas['DepartmentDto'][]>('/departments'), enabled: can && !project });
  if (!project && !can) return null;
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> New space</>}
      variant={project ? 'secondary' : 'primary'}
      title="New space"
      description={project ? `Read by the people of ${project.name}. Its members write in it.` : undefined}
      submit="Create"
      onSubmit={async (v) => {
        const place = project ? { projectId: project.id } : { organisationId: company, departmentId: v.departmentId || null };
        const space = await api<Schemas['WikiSpaceDetailDto']>('/knowledge/spaces', { method: 'POST', body: { name: v.name, about: v.about, reviewed: v.reviewed === 'on', ...place } });
        await refresh();
        router.push(`/knowledge/spaces/${space.id}`);
      }}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} placeholder={project ? 'Documentation' : 'Staff handbook'} />
      </Field>
      <Field label="What it is about" hint="Optional">
        <Textarea name="about" rows={2} maxLength={500} />
      </Field>
      {project ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Read by the people of" hint="And of the companies beneath it.">
            <Select value={company} onChange={(e) => setOrganisationId(e.target.value)}>
              {organisations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Department">
            <Select name="departmentId" key={company}>
              <option value="">Everyone there</option>
              {departments.data?.filter((d) => d.organisationId === company && !d.archived).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      <Checkbox name="reviewed" label="Check pages before they are published" hint="Writers send a page in, and someone who looks after the space publishes it." />
    </FormDialog>
  );
}

function SpaceList({ items }: { items: Schemas['WikiSpaceDto'][] }) {
  return (
    <ul aria-label="Spaces" className="divide-y divide-line">
      {items.map((s) => (
        <li key={s.id} className="px-5 py-4">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/knowledge/spaces/${s.id}`} className={linkStyle}>
              {s.name}
            </Link>
            {s.archived ? <Badge>Archived</Badge> : null}
          </p>
          {s.about ? <p className="mt-1 break-words">{s.about}</p> : null}
          <p className="mt-0.5 text-sm text-muted">
            {s.placeName}, {plural(s.pages, 'page')}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The documentation of one project, on its own page. */
export function ProjectPages({ project }: { project: Schemas['ProjectDto'] }) {
  const spaces = useQuery({ queryKey: ['knowledge', 'spaces', { projectId: project.id }], queryFn: () => api<Schemas['WikiSpacePageDto']>('/knowledge/spaces', { query: { projectId: project.id, pageSize: 100 } }) });
  return (
    <Panel title="Pages" icon={BookOpen} actions={project.canManage && !project.archived ? <NewSpace project={project} /> : null}>
      <QueryView query={spaces} rows={2}>
        {({ items }) => (items.length ? <SpaceList items={items} /> : <EmptyState title="No pages yet.">Documentation, decisions and guides of this project belong here.{project.canManage ? '' : ' A project manager can begin.'}</EmptyState>)}
      </QueryView>
    </Panel>
  );
}
type TreeItem = Schemas['WikiTreeItemDto'];

/** The pages of a space, each beneath the one it belongs to. */
export function PageTree({ tree, current, label }: { tree: TreeItem[]; current?: string; label: string }) {
  if (!tree.length) return null;
  return (
    <nav aria-label={label} className="text-sm">
      <Branch tree={tree} parentId={null} current={current} />
    </nav>
  );
}

function Branch({ tree, parentId, current }: { tree: TreeItem[]; parentId: string | null; current?: string }) {
  const here = tree.filter((p) => p.parentId === parentId);
  if (!here.length) return null;
  return (
    <ul className={parentId ? 'ml-3 border-l border-line pl-2' : undefined}>
      {here.map((p) => (
        <li key={p.id}>
          <Link
            href={`/knowledge/${p.id}${p.published ? '' : '?draft=true'}`}
            aria-current={p.id === current ? 'page' : undefined}
            className="flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 break-words hover:bg-sunken aria-[current]:bg-primary-soft aria-[current]:font-semibold"
          >
            <span className="min-w-0">{p.title}</span>
            {p.state === 'IN_REVIEW' ? <Badge tone="warn">To check</Badge> : p.published ? null : <Badge>Draft</Badge>}
          </Link>
          <Branch tree={tree} parentId={p.id} current={current} />
        </li>
      ))}
    </ul>
  );
}

/** Names with the pages above them, so that two "Overview" pages can be told apart. */
export function pagePaths(tree: TreeItem[]): { id: string; path: string }[] {
  const by = new Map(tree.map((p) => [p.id, p]));
  const path = (p: TreeItem): string => {
    const above = p.parentId ? by.get(p.parentId) : undefined;
    return above ? `${path(above)} › ${p.title}` : p.title;
  };
  return tree.map((p) => ({ id: p.id, path: path(p) }));
}

export const useSpace = (id: string | undefined) =>
  useQuery({ queryKey: ['knowledge', 'space', id], queryFn: () => api<Schemas['WikiSpaceDetailDto']>(`/knowledge/spaces/${id}`), enabled: Boolean(id) });

export function NewPage({ space, parentId, trigger }: { space: Schemas['WikiSpaceDetailDto']; parentId?: string; trigger?: string }) {
  const router = useRouter();
  const refresh = useRefreshKnowledge();
  const templates = useQuery({ queryKey: ['knowledge', 'templates'], queryFn: () => api<Schemas['PageTemplateListDto']>('/knowledge/templates'), staleTime: Infinity });
  const [template, setTemplate] = useState('');
  const paths = pagePaths(space.tree);
  const about = templates.data?.items.find((t) => t.key === template)?.about;
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> {trigger ?? 'New page'}</>}
      variant={trigger ? 'secondary' : 'primary'}
      title="New page"
      description="Only writers see it until it is published."
      submit="Create page"
      onSubmit={async (v) => {
        const page = await api<Schemas['WikiPageDto']>(`/knowledge/spaces/${space.id}/pages`, { method: 'POST', body: { title: v.title, kind: v.kind, parentId: v.parentId || null, template: v.template || undefined } });
        await refresh();
        router.push(`/knowledge/${page.id}?draft=true`);
      }}
    >
      <Field label="Title">
        <Input name="title" required maxLength={200} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start from" hint={about}>
          <Select name="template" value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">An empty page</option>
            {templates.data?.items.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kind">
          <Select name="kind" key={template} defaultValue={KIND_OF[template] ?? 'PAGE'}>
            {Object.entries(PAGE_KINDS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {paths.length ? (
        <Field label="Beneath">
          <Select name="parentId" defaultValue={parentId ?? ''}>
            <option value="">Nothing, at the top</option>
            {paths.map((p) => (
              <option key={p.id} value={p.id}>
                {p.path}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
    </FormDialog>
  );
}
const KIND_OF: Record<string, Schemas['WikiKind']> = { procedure: 'PROCEDURE', policy: 'POLICY', technical: 'TECHNICAL', training: 'TRAINING', faq: 'FAQ' };

export const PlaceNote = ({ space: s }: { space: Pick<Schemas['WikiSpaceDto'], 'placeName'> }) => (
  <span className="inline-flex items-center gap-1.5">
    <Lock aria-hidden className="size-3.5" /> Read by the people of {s.placeName}
  </span>
);
