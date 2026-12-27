'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, plural } from '@/shared/lib/format';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { useDepartments, useTeams } from './pickers';

type Department = Schemas['DepartmentDto'];
type Team = Schemas['TeamDto'];

function useSave() {
  const queries = useQueryClient();
  return async (path: string, method: 'POST' | 'PATCH', body: object, done: string) => {
    await api(path, { method, body });
    await queries.invalidateQueries();
    toast(done);
  };
}

export function Departments() {
  const organisationId = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => o.canManageDepartments && !o.archived) ?? [];
  const departments = useDepartments(organisationId);
  const teams = useTeams(organisationId);
  const [showArchived, setShowArchived] = useState(false);
  const save = useSave();
  return (
    <>
      <PageHeader
        title="Departments and teams"
        actions={
          organisations.length ? (
            <FormDialog
              variant="primary"
              trigger={<><Plus aria-hidden /> Add department</>}
              title="Add a department"
              submit="Add department"
              onSubmit={(v) => save('/departments', 'POST', given(v), `${v.name} added`)}
            >
              <Field label="Organisation">
                <Select name="organisationId" defaultValue={organisationId || organisations[0]?.id}>
                  {organisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Name">
                <Input name="name" required minLength={2} maxLength={120} />
              </Field>
              <Field label="Description">
                <Textarea name="description" maxLength={500} />
              </Field>
            </FormDialog>
          ) : null
        }
      />
      <div className="mb-4">
        <Checkbox label="Show archived" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
      </div>
      <QueryView query={departments}>
        {(rows) => {
          const shown = rows.filter((d) => showArchived || !d.archived);
          return shown.length ? (
            <div className="grid gap-5">
              {shown.map((d) => (
                <DepartmentPanel
                  key={d.id}
                  department={d}
                  teams={(teams.data ?? []).filter((t) => t.departmentId === d.id && (showArchived || !t.archived))}
                />
              ))}
            </div>
          ) : (
            <Panel>
              <EmptyState title="There are no departments here yet." />
            </Panel>
          );
        }}
      </QueryView>
    </>
  );
}

function DepartmentPanel({ department: d, teams }: { department: Department; teams: Team[] }) {
  const save = useSave();
  const path = `/departments/${d.id}`;
  return (
    <Panel
      title={`${d.name}, ${d.organisationName}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {d.archived ? <Badge>Archived</Badge> : null}
          {d.canManageTeams && !d.archived ? (
            <FormDialog
              trigger="Add team"
              label={`Add team to ${d.name}`}
              title={`Add a team to ${d.name}`}
              submit="Add team"
              onSubmit={(v) => save('/teams', 'POST', { ...given(v), departmentId: d.id }, `${v.name} added`)}
            >
              <Field label="Name">
                <Input name="name" required minLength={2} maxLength={120} />
              </Field>
              <PersonPicker name="leadId" label="Team lead" organisationId={d.organisationId} />
            </FormDialog>
          ) : null}
          {d.canManage ? (
            <>
              <FormDialog
                trigger="Edit"
                label={`Edit ${d.name}`}
                title={`Edit ${d.name}`}
                submit="Save changes"
                onSubmit={(v) =>
                  save(path, 'PATCH', { name: v.name, description: v.description || null, headId: v.headId || null }, 'Changes saved')
                }
              >
                <Field label="Name">
                  <Input name="name" required minLength={2} maxLength={120} defaultValue={d.name} />
                </Field>
                <Field label="Description">
                  <Textarea name="description" maxLength={500} defaultValue={d.description ?? ''} />
                </Field>
                <PersonPicker name="headId" label="Department head" organisationId={d.organisationId} defaultValue={d.head} />
              </FormDialog>
              <ArchiveButton name={d.name} archived={d.archived} path={path} />
            </>
          ) : null}
        </div>
      }
    >
      <div className="px-5 py-4">
        {d.description ? <p className="mb-2 max-w-prose">{d.description}</p> : null}
        <p className="text-muted">
          {plural(d.peopleCount, 'person', 'people')}. {d.head ? `Led by ${fullName(d.head)}.` : 'No department head.'}
        </p>
      </div>
      {teams.length ? (
        <ul className="divide-y divide-line border-t border-line">
          {teams.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 pr-5 pl-9">
              <div>
                <p className="font-medium">
                  {t.name} {t.archived ? <Badge>Archived</Badge> : null}
                </p>
                <p className="text-sm text-muted">
                  {plural(t.peopleCount, 'person', 'people')}. {t.lead ? `Led by ${fullName(t.lead)}.` : 'No team lead.'}
                </p>
              </div>
              {t.canManage ? (
                <div className="flex gap-2">
                  <FormDialog
                    trigger="Edit"
                    label={`Edit ${t.name}`}
                    title={`Edit ${t.name}`}
                    submit="Save changes"
                    onSubmit={(v) => save(`/teams/${t.id}`, 'PATCH', { name: v.name, leadId: v.leadId || null }, 'Changes saved')}
                  >
                    <Field label="Name">
                      <Input name="name" required minLength={2} maxLength={120} defaultValue={t.name} />
                    </Field>
                    <PersonPicker name="leadId" label="Team lead" organisationId={t.organisationId} defaultValue={t.lead} />
                  </FormDialog>
                  <ArchiveButton name={t.name} archived={t.archived} path={`/teams/${t.id}`} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

function ArchiveButton({ name, archived, path }: { name: string; archived: boolean; path: string }) {
  const save = useSave();
  const verb = archived ? 'Restore' : 'Archive';
  return (
    <ConfirmButton
      trigger={verb}
      label={`${verb} ${name}`}
      title={`${verb} ${name}?`}
      description={archived ? 'It becomes available again.' : 'Its history is kept, but nobody can be placed in it.'}
      confirm={verb}
      onConfirm={() => save(path, 'PATCH', { archived: !archived }, `${name} ${archived ? 'restored' : 'archived'}`)}
    />
  );
}
