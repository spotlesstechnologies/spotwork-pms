'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState } from '@/shared/ui/data';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { PageHeader } from '@/shared/ui/primitives';
import { ProjectList } from '@/shared/work/project-list';
import { PortfolioTimeline, ViewSwitch } from '@/shared/work/timeline';
import { TemplateField, TemplatesPanel } from './templates';

const VIEWS = [{ name: 'List', href: '/projects' }, { name: 'Timeline', href: '/projects?view=timeline' }];

export function Projects({ timeline }: { timeline?: boolean }) {
  const organisationId = useOrganisationFilter();
  const mayCreate = useCan()('project.create');
  return (
    <>
      <PageHeader title="Projects" description="Projects you take part in or oversee." actions={<><ViewSwitch views={VIEWS} current={timeline ? 'Timeline' : 'List'} />{mayCreate ? <NewProject /> : null}</>} />
      {timeline ? <PortfolioTimeline organisationId={organisationId} href={(p) => `/projects/${p.id}?view=timeline`} /> : <ProjectList
        organisationId={organisationId}
        href={(p) => `/projects/${p.id}`}
        empty={
          <EmptyState title="You are not in any open project here.">
            {mayCreate ? 'Create one to get started.' : 'A project manager can add you to one.'}
          </EmptyState>
        }
      />}
      {timeline ? null : <TemplatesPanel />}
    </>
  );
}

/** "Checkout refresh" becomes CHEC, "Driver onboarding app" becomes DOA. */
export function suggestKey(name: string): string {
  const words = name.toUpperCase().match(/[A-Z][A-Z0-9]*/g) ?? [];
  return (words.length > 2 ? words.map((w) => w[0]).join('') : (words[0] ?? '')).slice(0, 4);
}

function NewProject() {
  const router = useRouter();
  const queries = useQueryClient();
  const create = async ({ place = '', ...values }: Record<string, string>) => {
    const [organisationId, departmentId] = place.split('|');
    const project = await api<Schemas['ProjectDto']>('/projects', {
      method: 'POST',
      body: { ...given(values), organisationId, departmentId: departmentId || null },
    });
    await queries.invalidateQueries({ queryKey: ['projects'] });
    router.push(`/projects/${project.id}`);
  };
  return (
    <FormDialog
      variant="primary"
      trigger={<><Plus aria-hidden /> New project</>}
      title="Create a project"
      description="You will be its owner. You can add people, or hand it over, afterwards."
      submit="Create project"
      onSubmit={create}
    >
      <TemplateField />
      <NameAndKey />
      <PlaceField />
      <Field label="What is it for?">
        <Textarea name="description" maxLength={5000} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts">
          <Input type="date" name="startDate" />
        </Field>
        <Field label="Due">
          <Input type="date" name="dueDate" />
        </Field>
      </div>
    </FormDialog>
  );
}

function NameAndKey() {
  const [name, setName] = useState('');
  const [key, setKey] = useState<string | null>(null);
  return (
    <div className="grid gap-4 sm:grid-cols-[3fr_1fr]">
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Key" hint="Starts every task number. Permanent.">
        <Input
          name="key"
          required
          pattern="[A-Z][A-Z0-9]{1,9}"
          title="2 to 10 capital letters or numbers, starting with a letter"
          maxLength={10}
          value={key ?? suggestKey(name)}
          onChange={(e) => setKey(e.target.value.toUpperCase())}
        />
      </Field>
    </div>
  );
}

/**
 * Only the places where this person's role lets them create projects. Someone who
 * leads a department may not see its organisation, so departments name their own.
 */
function PlaceField() {
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const departments = useQuery({ queryKey: ['departments'], queryFn: () => api<Schemas['DepartmentDto'][]>('/departments') });
  const open = departments.data?.filter((d) => d.canCreateProjects && !d.archived) ?? [];
  const whole = organisations.filter((o) => o.canCreateProjects);
  const names = new Map([...whole.map((o) => [o.id, o.name] as const), ...open.map((d) => [d.organisationId, d.organisationName] as const)]);
  const groups = [...names].map(([id, name]) => ({
    id,
    name,
    canCreateProjects: whole.some((o) => o.id === id),
    departments: open.filter((d) => d.organisationId === id),
  }));
  return (
    <Field label="Belongs to">
      <Select name="place" required defaultValue="">
        <option value="">Choose one</option>
        {groups.map((o) => (
          <optgroup key={o.id} label={o.name}>
            {o.canCreateProjects ? <option value={o.id}>{o.name}, whole organisation</option> : null}
            {o.departments.map((d) => (
              <option key={d.id} value={`${o.id}|${d.id}`}>
                {o.name}, {d.name}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </Field>
  );
}
