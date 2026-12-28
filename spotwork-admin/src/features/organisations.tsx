'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, type Schemas } from '@/shared/lib/api';
import { label } from '@/shared/lib/format';
import { useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { CompanyCards } from './companies';

type Organisation = Schemas['OrganisationDto'];

export function Organisations() {
  const query = useOrganisations();
  const queries = useQueryClient();
  const save = async (path: string, method: 'POST' | 'PATCH', body: object, done: string) => {
    await api(path, { method, body });
    await queries.invalidateQueries();
    toast(done);
  };
  const parents = query.data?.filter((o) => o.canAddChild && !o.archived) ?? [];

  return (
    <>
      <PageHeader
        title="Organisations & Brands"
        description="The parent company, its subsidiaries and brands."
        actions={
          parents.length ? (
            <FormDialog
              variant="primary"
              trigger={<><Plus aria-hidden /> Add organisation</>}
              title="Add an organisation"
              submit="Add organisation"
              onSubmit={(v) => save('/organisations', 'POST', v, `${v.name} added`)}
            >
              <Field label="Name">
                <Input name="name" required minLength={2} maxLength={120} />
              </Field>
              <Field label="Short identifier" hint="Lowercase letters, numbers and hyphens. It cannot be changed later.">
                <Input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lowercase letters, numbers and hyphens" maxLength={60} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Type">
                  <Select name="type">
                    <option value="SUBSIDIARY">Subsidiary</option>
                    <option value="BRAND">Brand</option>
                  </Select>
                </Field>
                <Field label="Belongs to">
                  <Select name="parentId">
                    {parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Colour />
            </FormDialog>
          ) : null
        }
      />
      <div className="grid grid-cols-1 gap-3.5">
      {query.data ? <CompanyCards companies={query.data.filter((o) => !o.archived)} /> : null}
      <Panel title="Structure">
        <QueryView query={query}>
          {(rows) =>
            rows.length ? (
              <Table caption="Organisations" head={['Name', 'Type', 'Belongs to', 'Departments', 'People', 'Actions']}>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td className="font-medium whitespace-nowrap">
                      <OrgName org={o} /> {o.archived ? <Badge>Archived</Badge> : null}
                    </td>
                    <td className="whitespace-nowrap">{label(o.type)}</td>
                    <td>{rows.find((p) => p.id === o.parentId)?.name}</td>
                    <td className="tabular-nums">{o.departmentCount}</td>
                    <td className="tabular-nums">{o.peopleCount}</td>
                    <td>{o.canManage ? <Actions organisation={o} save={save} /> : null}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="No organisations are visible to you." />
            )
          }
        </QueryView>
      </Panel>
      </div>
    </>
  );
}

function Actions({ organisation: o, save }: {
  organisation: Organisation;
  save: (path: string, method: 'POST' | 'PATCH', body: object, done: string) => Promise<void>;
}) {
  const path = `/organisations/${o.id}`;
  return (
    <div className="flex gap-2">
      <FormDialog trigger="Edit" label={`Edit ${o.name}`} title={`Edit ${o.name}`} submit="Save changes" onSubmit={(v) => save(path, 'PATCH', v, 'Changes saved')}>
        <Field label="Name">
          <Input name="name" required minLength={2} maxLength={120} defaultValue={o.name} />
        </Field>
        <Colour value={o.colour} />
      </FormDialog>
      {o.type === 'PARENT' ? null : (
        <ConfirmButton
          trigger={o.archived ? 'Restore' : 'Archive'}
          label={`${o.archived ? 'Restore' : 'Archive'} ${o.name}`}
          title={`${o.archived ? 'Restore' : 'Archive'} ${o.name}?`}
          description={o.archived ? 'It becomes available again.' : 'Its records are kept, but nobody can be added to it.'}
          confirm={o.archived ? 'Restore' : 'Archive'}
          onConfirm={() => save(path, 'PATCH', { archived: !o.archived }, o.archived ? 'Restored' : 'Archived')}
        />
      )}
    </div>
  );
}

const Colour = ({ value = '#0f5c6e' }: { value?: string }) => (
  <Field label="Identifying colour" hint="Used for the spot beside its name.">
    <Input name="colour" type="color" defaultValue={value} className="w-20 p-1" />
  </Field>
);
