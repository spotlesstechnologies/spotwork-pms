'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { plural } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisations } from '@/shared/shell/app-shell';
import { QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Badge, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type Role = Schemas['RoleDto'];
type Permission = Schemas['PermissionDto'];

export function Roles() {
  const can = useCan();
  const queries = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles') });
  const catalogue = useQuery({ queryKey: ['permissions'], queryFn: () => api<Permission[]>('/roles/permissions') });
  const organisations = useOrganisations().data?.filter((o) => o.canAddChild && !o.archived) ?? [];
  const permissions = catalogue.data ?? [];
  const describe = new Map(permissions.map((p) => [p.key, p.description]));
  const act = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/roles${path}`, { method, body });
    await queries.invalidateQueries();
    toast(done);
  };

  return (
    <>
      <PageHeader
        title="Roles"
        description="A role is a set of permissions. Grant it to someone from their employee page, for an organisation, department or team."
        actions={
          can('role.manage') && organisations.length ? (
            <FormDialog
              variant="primary"
              trigger={<><Plus aria-hidden /> Create role</>}
              title="Create a custom role"
              submit="Create role"
              onSubmit={(v) => act('', 'POST', toBody(v), `${v.name} created`)}
            >
              <Field label="Available in" hint="The role can be used in this organisation and those below it.">
                <Select name="organisationId">
                  {organisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <RoleFields permissions={permissions} />
            </FormDialog>
          ) : null
        }
      />
      <QueryView query={roles} rows={8}>
        {(rows) => (
          <div className="grid gap-4">
            {rows.map((r) => (
              <Panel
                key={r.id}
                title={r.name}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.isSystem ? 'neutral' : 'primary'}>{r.isSystem ? 'Built in' : (r.organisationName ?? 'Custom')}</Badge>
                    {r.canManage ? (
                      <>
                        <FormDialog trigger="Edit" label={`Edit ${r.name}`} title={`Edit ${r.name}`} submit="Save changes" onSubmit={(v) => act(`/${r.id}`, 'PATCH', toBody(v), 'Changes saved')}>
                          <RoleFields permissions={permissions} role={r} />
                        </FormDialog>
                        <ConfirmButton
                          trigger="Delete"
                          label={`Delete ${r.name}`}
                          title={`Delete ${r.name}?`}
                          description="This cannot be undone. A role that someone holds cannot be deleted."
                          confirm="Delete role"
                          onConfirm={() => act(`/${r.id}`, 'DELETE', undefined, 'Role deleted')}
                        />
                      </>
                    ) : null}
                  </div>
                }
              >
                <div className="px-5 py-4">
                  <p>
                    {r.description} <span className="text-muted">Held by {plural(r.holderCount, 'person', 'people')}.</span>
                  </p>
                  {r.permissions.length ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm font-medium text-primary">{plural(r.permissions.length, 'permission')}</summary>
                      <ul className="mt-2 grid list-disc gap-1 pl-5 text-sm sm:grid-cols-2">
                        {r.permissions.map((k) => (
                          <li key={k}>{describe.get(k) ?? k}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              </Panel>
            ))}
          </div>
        )}
      </QueryView>
    </>
  );
}

/** Ticked permissions travel in one hidden field, because the form keeps one value per name. */
const toBody = ({ permissions, ...rest }: FormValues) => ({ ...rest, permissions: permissions ? permissions.split(',') : [] });

function RoleFields({ permissions, role }: { permissions: Permission[]; role?: Role }) {
  const [chosen, setChosen] = useState(() => new Set(role?.permissions));
  const toggle = (key: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={80} defaultValue={role?.name} />
      </Field>
      <Field label="Description">
        <Textarea name="description" maxLength={300} defaultValue={role?.description} />
      </Field>
      <input type="hidden" name="permissions" value={[...chosen].join(',')} />
      {[...Map.groupBy(permissions, (p) => p.category)].map(([category, items]) => (
        <fieldset key={category} className="border-t border-line pt-3">
          <legend className="float-left mb-1 w-full font-medium">{category}</legend>
          {items.map((p) => (
            <Checkbox key={p.key} label={p.description} hint={p.privileged ? 'Requires multi-factor authentication' : undefined} checked={chosen.has(p.key)} onChange={() => toggle(p.key)} />
          ))}
        </fieldset>
      ))}
    </>
  );
}
