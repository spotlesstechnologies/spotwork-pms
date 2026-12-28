'use client';

import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { fullName, label } from '../lib/format';
import { useCan } from '../lib/session';
import { Table } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Field, Select } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Badge, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';
import { PeopleChoice } from './people-choice';
import { useRefreshWork } from './task-form';

type Project = Schemas['ProjectDto'];
const ROLES = [
  ['MEMBER', 'Member: creates and changes tasks'],
  ['MANAGER', 'Manager: also runs the project and its people'],
  ['VIEWER', 'Viewer: reads only'],
] as const;

function RoleField({ value = 'MEMBER' }: { value?: string }) {
  return (
    <Field label="What they can do">
      <Select name="role" defaultValue={value}>
        {ROLES.map(([role, text]) => (
          <option key={role} value={role}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Who works on a project. Its managers add people, and that is how they are given the project. */
export function ProjectMembers({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const [chosen, setChosen] = useState<Schemas['PersonRefDto'][]>([]);
  const save = async (path: string, method: 'POST' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}${path}`, { method, body });
    await refresh();
    toast(done);
  };
  const add = async (role?: string) => {
    if (!chosen.length) throw new Error('Choose at least one person.');
    for (const person of chosen) await api(`/projects/${p.id}/members`, { method: 'POST', body: { userId: person.id, role } });
    await refresh();
    toast(chosen.length === 1 ? `${fullName(chosen[0]!)} was added to the project` : `${chosen.length} people were added to the project`);
  };
  const seesDirectory = useCan()('employee.read');
  const manage = p.canManage && !p.archived;
  return (
    <Panel
      title="People"
      actions={
        manage && seesDirectory ? (
          <FormDialog trigger="Add people" title={`Add people to ${p.name}`} description="They are told at once, and can then be given its tasks." submit="Add" onOpenChange={() => setChosen([])} onSubmit={(v) => add(v.role)}>
            <PeopleChoice chosen={chosen} onChange={setChosen} exclude={p.members.map((m) => m.id)} withMe hint="Everyone you choose gets the same role" />
            <RoleField />
          </FormDialog>
        ) : null
      }
    >
      <Table caption="People in this project" head={['Name', 'Job title', 'Role', ...(manage ? ['Actions'] : [])]}>
        {p.members.map((m) => (
          <tr key={m.id}>
            <td className="font-medium whitespace-nowrap">{fullName(m)}</td>
            <td>{m.jobTitle}</td>
            <td>{m.id === p.owner?.id ? <Badge tone="primary">Owner</Badge> : label(m.role)}</td>
            {manage ? (
              <td>
                {m.id === p.owner?.id ? null : (
                  <div className="flex gap-2">
                    <FormDialog
                      trigger="Change"
                      label={`Change what ${fullName(m)} can do`}
                      title={`Change ${fullName(m)}'s role`}
                      description="Someone who becomes a viewer is taken off this project's tasks."
                      submit="Save"
                      onSubmit={(v) => save('/members', 'POST', { userId: m.id, role: v.role }, 'Role changed')}
                    >
                      <RoleField value={m.role} />
                    </FormDialog>
                    <ConfirmButton
                      variant="ghost"
                      trigger="Remove"
                      label={`Remove ${fullName(m)}`}
                      title={`Remove ${fullName(m)}?`}
                      description="They lose access to the project at once and are taken off its tasks."
                      confirm="Remove"
                      onConfirm={() => save(`/members/${m.id}`, 'DELETE', undefined, 'Removed from the project')}
                    />
                  </div>
                )}
              </td>
            ) : null}
          </tr>
        ))}
      </Table>
    </Panel>
  );
}
