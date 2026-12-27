'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName, label } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, buttonStyles, Facts, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { Progress } from '@/shared/work/project-list';
import { LabelsPanel } from './labels';
import { RecurringPanel } from './recurring';
import { useRefreshWork } from './task-form';
import { SaveTemplate } from './templates';
import { WorkflowPanel } from './workflow';

type Project = Schemas['ProjectDto'];
const ROLES = [
  ['MEMBER', 'Member: creates and changes tasks'],
  ['MANAGER', 'Manager: also runs the project and its people'],
  ['VIEWER', 'Viewer: reads only'],
] as const;

export function ProjectAbout({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <div className="grid gap-6">
      <Panel
        title="About"
        actions={
          p.canManage || p.channelId ? (
            <div className="flex flex-wrap gap-2">
              <ProjectChat project={p} />
              {!p.canManage ? null : <>
              {p.archived ? null : <><EditProject project={p} save={save} /><SaveTemplate project={p} /></>}
              <ConfirmButton
                trigger={p.archived ? 'Restore' : 'Archive'}
                title={p.archived ? `Restore ${p.name}?` : `Archive ${p.name}?`}
                description={
                  p.archived
                    ? 'Its members will be able to work on it again.'
                    : 'It leaves every list and figure, and nobody can change its tasks. You can restore it later.'
                }
                confirm={p.archived ? 'Restore project' : 'Archive project'}
                onConfirm={() => save('', 'PATCH', { archived: !p.archived }, p.archived ? 'Project restored' : 'Project archived')}
              />
              </>}
            </div>
          ) : null
        }
      >
        {p.description ? <p className="max-w-prose px-5 pt-5 break-words whitespace-pre-wrap">{p.description}</p> : null}
        <Facts
          items={[
            ['Owner', p.owner ? fullName(p.owner) : null],
            ['Belongs to', [p.organisation.name, p.departmentName].filter(Boolean).join(', ')],
            ['Starts', p.startDate ? formatDate(p.startDate) : null],
            ['Due', p.dueDate ? formatDate(p.dueDate) : null],
            ['Progress', <Progress key="p" project={p} />],
          ]}
        />
      </Panel>
      <Members project={p} save={save} />
      <WorkflowPanel project={p} />
      <LabelsPanel project={p} />
      <RecurringPanel project={p} />
    </div>
  );
}

/** One channel for the people of the project, who join and leave it with the project. */
export function ProjectChat({ project: p }: { project: Project }) {
  const router = useRouter();
  const refresh = useRefreshWork();
  if (p.channelId) return <Link href={`/chat/${p.channelId}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open chat</Link>;
  if (!p.canManage || p.archived) return null;
  return (
    <ConfirmButton
      trigger="Start a channel"
      title={`Start a channel for ${p.name}?`}
      description="Everyone in the project joins it, and leaves it when they leave the project. Nobody else can read it."
      confirm="Start channel"
      tone="primary"
      onConfirm={async () => {
        const channel = await api<Schemas['ChannelDto']>('/chat/channels', { method: 'POST', body: { name: p.name.slice(0, 80), isPrivate: true, projectId: p.id } });
        await refresh();
        router.push(`/chat/${channel.id}`);
      }}
    />
  );
}

type Save = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;

function EditProject({ project: p, save }: { project: Project; save: Save }) {
  return (
    <FormDialog
      trigger="Edit"
      title={`Edit ${p.name}`}
      submit="Save changes"
      onSubmit={(v) => save('', 'PATCH', { ...v, startDate: v.startDate || null, dueDate: v.dueDate || null }, 'Project saved')}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={p.name} />
      </Field>
      <Field label="What is it for?">
        <Textarea name="description" maxLength={5000} defaultValue={p.description} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Stage">
          <Select name="status" defaultValue={p.status}>
            {(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Health">
          <Select name="health" defaultValue={p.health}>
            {(['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starts">
          <Input type="date" name="startDate" defaultValue={p.startDate?.slice(0, 10)} />
        </Field>
        <Field label="Due">
          <Input type="date" name="dueDate" defaultValue={p.dueDate?.slice(0, 10)} />
        </Field>
      </div>
      <Field label="Owner" hint="Choose from the project's people. The owner can always manage the project.">
        <Select name="ownerId" defaultValue={p.owner?.id}>
          {p.members.map((m) => (
            <option key={m.id} value={m.id}>
              {fullName(m)}
            </option>
          ))}
        </Select>
      </Field>
    </FormDialog>
  );
}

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

function Members({ project: p, save }: { project: Project; save: Save }) {
  const seesDirectory = useCan()('employee.read');
  const manage = p.canManage && !p.archived;
  return (
    <Panel
      title="People"
      actions={
        manage && seesDirectory ? (
          <FormDialog trigger="Add someone" title={`Add someone to ${p.name}`} submit="Add" onSubmit={(v) => save('/members', 'POST', v, 'Added to the project')}>
            <PersonPicker name="userId" label="Person" required exclude={p.members.map((m) => m.id)} />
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
