'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { useCan, useMe } from '../lib/session';
import { useOrganisations } from '../shell/organisation';
import { Field, Input, Select, Textarea } from '../ui/form';
import { FormDialog, given } from '../ui/form-dialog';
import { PersonPicker } from '../ui/person-picker';
import { toast } from '../ui/toast';
import { PeopleChoice } from './people-choice';
import { TemplateField } from './templates';

/** "Checkout refresh" becomes CHEC, "Driver onboarding app" becomes DOA. */
export function suggestKey(name: string): string {
  const words = name.toUpperCase().match(/[A-Z][A-Z0-9]*/g) ?? [];
  return (words.length > 2 ? words.map((w) => w[0]).join('') : (words[0] ?? '')).slice(0, 4);
}

export function NewProject(opened: { open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const router = useRouter();
  const queries = useQueryClient();
  const me = useMe();
  const seesDirectory = useCan()('employee.read');
  const [people, setPeople] = useState<Schemas['PersonRefDto'][]>([]);
  const create = async ({ place = '', ...values }: Record<string, string>) => {
    const [organisationId, departmentId] = place.split('|');
    const project = await api<Schemas['ProjectDto']>('/projects', {
      method: 'POST',
      body: { ...given(values), organisationId, departmentId: departmentId || null },
    });
    // The project is there by now, so whoever cannot be added is named and nothing is lost.
    const left: string[] = [];
    for (const p of people) {
      if (p.id === project.owner?.id) continue;
      await api(`/projects/${project.id}/members`, { method: 'POST', body: { userId: p.id, role: 'MEMBER' } }).catch(() => left.push(fullName(p)));
    }
    if (left.length) toast(`${left.join(', ')} could not be added. Try again on the project's page.`);
    await queries.invalidateQueries({ queryKey: ['projects'] });
    router.push(`/projects/${project.id}`);
  };
  return (
    <FormDialog
      {...opened}
      variant="primary"
      trigger={<><Plus aria-hidden /> New project</>}
      title="Create a project"
      description={seesDirectory ? 'Choose who owns it and who works on it. Both can change afterwards.' : 'You will be its owner. You can add people, or hand it over, afterwards.'}
      onOpenChange={(open) => {
        setPeople([]);
        opened.onOpenChange?.(open);
      }}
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
      {seesDirectory ? (
        <>
          <PersonPicker name="ownerId" label="Owner" required defaultValue={me} />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Assign people</legend>
            <PeopleChoice chosen={people} onChange={setPeople} withMe hint="They join the project and are told at once" />
          </fieldset>
        </>
      ) : null}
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
