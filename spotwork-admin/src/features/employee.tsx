'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, fullName, label } from '@/shared/lib/format';
import { useCan, useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { CopyField } from '@/shared/ui/copy-field';
import { ConfirmButton, Dialog } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { CallButtons } from '@/shared/chat/call-window';
import { MessageButton } from '@/shared/chat/start';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, buttonStyles, Facts, Notice, OrgName, PageHeader, Panel, statusTone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { EMPLOYMENT_TYPES, options, WORK_MODES } from './employees';
import { PlacePicker, RolePicker } from './pickers';
import { StartChecklist } from './staff-checklist';

type EmployeeDto = Schemas['EmployeeDto'];
type Act = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;

export function Employee({ id }: { id: string }) {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ['employee', id], queryFn: () => api<EmployeeDto>(`/employees/${id}`) });
  const act: Act = async (path, method, body, done) => {
    await api(`/employees/${id}${path}`, { method, body });
    await queries.invalidateQueries();
    toast(done);
  };
  return (
    <>
      <Link href="/employees" className="mb-4 inline-block text-sm font-medium text-primary underline">
        All employees
      </Link>
      <QueryView query={query}>
        {(p) => (
          <>
            <PageHeader
              title={fullName(p)}
              description={
                <span className="flex flex-wrap items-center gap-3">
                  {p.jobTitle}
                  {p.status ? <Badge tone={statusTone(p.status)}>{label(p.status)}</Badge> : null}
                </span>
              }
              actions={
                <>
                  {p.status === 'ACTIVE' ? <><MessageButton userId={p.id} /><CallButtons userId={p.id} name={fullName(p)} labelled /></> : null}
                  {p.actions.manage ? <Checklist person={p} /> : null}
                  <AccountActions person={p} act={act} />
                </>
              }
            />
            <div className="grid gap-6">
              <Details person={p} act={act} />
              <Positions person={p} act={act} />
              {p.details ? <Roles person={p} roles={p.details.roles} act={act} /> : null}
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}

/** The one that is going on, or a button to start one. */
function Checklist({ person: p }: { person: EmployeeDto }) {
  const router = useRouter();
  const open = useQuery({ queryKey: ['staff-checklists', 'of', p.id], queryFn: () => api<Schemas['StaffChecklistPageDto']>('/staff-checklists', { query: { userId: p.id } }) });
  const running = open.data?.items[0];
  if (!open.data) return null;
  if (!running) return p.status === 'DEACTIVATED' ? null : <StartChecklist person={p} onStarted={(c) => router.push(`/checklists/${c.id}`)} />;
  return (
    <Link href={`/checklists/${running.id}`} className="text-sm font-medium text-primary underline">
      {running.kind === 'JOINING' ? 'Joining' : 'Leaving'}: {running.done} of {running.total} done
    </Link>
  );
}

/** For staff who are not reached by email: the administrator sends the link in any other way. */
const LINKS = {
  invitation: {
    path: 'invitation/link',
    button: 'Get invitation link',
    name: 'Invitation link',
    about: 'Send it to this person only: whoever opens it first chooses the password. It works once, for 7 days, and replaces any link sent before.',
    words: (p: EmployeeDto) => `Hello ${p.firstName}, you are invited to SpotWork. Open this link to choose your password. It works once, for 7 days. Your sign-in name is ${p.email}.`,
  },
  password: {
    path: 'password/link',
    button: 'Get password reset link',
    name: 'Password reset link',
    about: 'Make sure that they asked for it themselves, and send it to this person only: whoever opens it first chooses the new password. It works once, for 24 hours, and replaces any link sent before.',
    words: (p: EmployeeDto) => `Hello ${p.firstName}, open this link to choose a new password for SpotWork. It works once, for 24 hours. Your sign-in name is ${p.email}.`,
  },
};

function HandedLink({ person: p, kind }: { person: EmployeeDto; kind: keyof typeof LINKS }) {
  const about = LINKS[kind];
  const [url, setUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const make = async () => setUrl((await api<Schemas['HandedLinkDto']>(`/employees/${p.id}/${about.path}`, { method: 'POST' })).url);
  const invite = () => {
    setBusy(true);
    make()
      .catch((e: Error) => toast(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <>
      {kind === 'password' ? (
        <ConfirmButton
          trigger={about.button}
          title={`Reset the password of ${fullName(p)}?`}
          description="They are told in SpotWork that you made the link, and it is kept in the audit log. Their password stays the same until they use it. Then they are signed out everywhere."
          confirm="Make the link"
          tone="primary"
          onConfirm={make}
        />
      ) : (
        <Button size="sm" variant="secondary" busy={busy} onClick={invite}>
          {about.button}
        </Button>
      )}
      <Dialog open={Boolean(url)} onOpenChange={(open) => (open ? undefined : setUrl(undefined))} title={`${about.name} for ${fullName(p)}`} description={about.about}>
        {url ? (
          <div className="grid gap-4">
            {['localhost', '127.0.0.1'].includes(new URL(url).hostname) ? <Notice tone="warn">This link opens only on the computer that runs SpotWork. Staff elsewhere cannot use it yet.</Notice> : null}
            <CopyField label={about.name} value={url} />
            <a href={`https://wa.me/?text=${encodeURIComponent(`${about.words(p)} ${url}`)}`} target="_blank" rel="noopener noreferrer" className={buttonStyles({ variant: 'secondary' })}>
              Send with WhatsApp
            </a>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

function AccountActions({ person: p, act }: { person: EmployeeDto; act: Act }) {
  const queries = useQueryClient();
  const me = useMe();
  const statusAction = (status: string, verb: string, description: string, done: string) => (
    <FormDialog
      trigger={verb}
      title={`${verb} ${fullName(p)}?`}
      description={description}
      submit={verb}
      onSubmit={(v) => act('/status', 'POST', { status, reason: v.reason }, done)}
    >
      <Field label="Reason" hint="Kept in the audit log.">
        <Input name="reason" required minLength={3} maxLength={300} />
      </Field>
    </FormDialog>
  );
  return (
    <>
      {p.actions.manage && p.status === 'INVITED' ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void api<Schemas['InvitedEmployeeDto']>(`/employees/${p.id}/invitation`, { method: 'POST' })
              .then((r) => toast(r.invitationSent ? 'Invitation sent again' : 'The email could not be sent. Try again later.'))
              .catch((e: Error) => toast(e.message))
              .finally(() => void queries.invalidateQueries({ queryKey: ['employee', p.id] }))
          }
        >
          Resend invitation
        </Button>
      ) : null}
      {p.actions.manage && p.status === 'INVITED' ? <HandedLink person={p} kind="invitation" /> : null}
      {p.actions.manage && p.status === 'ACTIVE' && p.id !== me.id ? <HandedLink person={p} kind="password" /> : null}
      {p.actions.revokeSessions ? (
        <ConfirmButton
          trigger="End sessions"
          title={`Sign ${fullName(p)} out everywhere?`}
          description="They can sign in again with their password."
          confirm="End sessions"
          onConfirm={() => act('/sessions', 'DELETE', undefined, 'All sessions ended')}
        />
      ) : null}
      {p.actions.manage && (p.status === 'ACTIVE' || p.status === 'INVITED')
        ? statusAction('SUSPENDED', 'Suspend', 'They are signed out at once and cannot sign in until reactivated.', 'Account suspended')
        : null}
      {p.actions.manage && (p.status === 'SUSPENDED' || p.status === 'DEACTIVATED')
        ? statusAction('ACTIVE', 'Reactivate', 'They can sign in again.', 'Account reactivated')
        : null}
      {p.actions.manage && p.status === 'SUSPENDED'
        ? statusAction('DEACTIVATED', 'Deactivate', 'For people who have left. Their history is kept.', 'Account deactivated')
        : null}
    </>
  );
}

function Details({ person: p, act }: { person: EmployeeDto; act: Act }) {
  const d = p.details;
  return (
    <Panel
      title="Employment"
      actions={
        p.actions.manage && d ? (
          <FormDialog
            trigger="Edit"
            label="Edit employment"
            title={`Edit ${fullName(p)}`}
            submit="Save changes"
            onSubmit={({ startDate, managerId, ...v }) =>
              act('', 'PATCH', { ...v, startDate: startDate || null, managerId: managerId || null }, 'Changes saved')
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name">
                <Input name="firstName" required maxLength={80} defaultValue={p.firstName} />
              </Field>
              <Field label="Last name">
                <Input name="lastName" required maxLength={80} defaultValue={p.lastName} />
              </Field>
            </div>
            <Field label="Job title">
              <Input name="jobTitle" required minLength={2} maxLength={120} defaultValue={p.jobTitle} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Employment">
                <Select name="employmentType" defaultValue={d.employmentType}>
                  {options(EMPLOYMENT_TYPES)}
                </Select>
              </Field>
              <Field label="Works">
                <Select name="workMode" defaultValue={p.workMode}>
                  {options(WORK_MODES)}
                </Select>
              </Field>
              <Field label="Start date">
                <Input name="startDate" type="date" defaultValue={d.startDate?.slice(0, 10) ?? ''} />
              </Field>
              <PersonPicker name="managerId" label="Reports to" defaultValue={p.manager} exclude={[p.id]} />
            </div>
          </FormDialog>
        ) : null
      }
    >
      <Facts
        items={[
          ['Email', p.email],
          ['Staff number', p.staffNumber],
          ['Reports to', p.manager ? <Link key="m" href={`/employees/${p.manager.id}`} className="text-primary underline">{fullName(p.manager)}</Link> : null],
          ['Works', label(p.workMode)],
          ...(d
            ? ([
                ['Employment', label(d.employmentType)],
                ['Started', d.startDate && formatDate(d.startDate)],
                ['Phone', d.phone],
                ['Time zone', d.timezone],
                ['Last sign-in', d.lastLoginAt ? formatDateTime(d.lastLoginAt) : 'Never'],
              ] as [string, string | null][])
            : []),
        ]}
      />
    </Panel>
  );
}

function Positions({ person: p, act }: { person: EmployeeDto; act: Act }) {
  const can = useCan();
  return (
    <Panel
      title="Positions"
      actions={
        can('employee.manage') ? (
          <FormDialog
            trigger="Add position"
            title="Add a position"
            submit="Add position"
            onSubmit={({ isPrimary, ...v }) => act('/memberships', 'POST', { ...given(v), isPrimary: isPrimary === 'on' }, 'Position added')}
          >
            <PlacePicker />
            <Checkbox name="isPrimary" label="Make this their primary position" />
          </FormDialog>
        ) : null
      }
    >
      <ul className="divide-y divide-line">
        {p.memberships.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div>
              <OrgName org={m.organisation} />
              <p className="text-sm text-muted">{[m.department?.name, m.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}</p>
            </div>
            {m.isPrimary ? (
              <Badge tone="primary">Primary</Badge>
            ) : p.actions.manage ? (
              <ConfirmButton
                trigger="Remove"
                label={`Remove position at ${m.organisation.name}`}
                title="Remove this position?"
                description="Roles they hold there are separate. Remove those below if they should also end."
                confirm="Remove position"
                onConfirm={() => act(`/memberships/${m.id}`, 'DELETE', undefined, 'Position removed')}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Roles({ person: p, roles, act }: { person: EmployeeDto; roles: Schemas['RoleGrantDto'][]; act: Act }) {
  return (
    <Panel
      title="Roles"
      actions={
        p.actions.assignRoles ? (
          <FormDialog
            trigger="Grant role"
            title="Grant a role"
            description="You can only grant roles whose permissions you hold yourself in that place."
            submit="Grant role"
            onSubmit={({ includeDescendants, expiresAt, ...v }) =>
              act(
                '/roles',
                'POST',
                {
                  ...given(v),
                  includeDescendants: includeDescendants === 'on',
                  // End of the chosen day, in the administrator's time zone.
                  ...(expiresAt ? { expiresAt: new Date(`${expiresAt}T23:59:59`).toISOString() } : {}),
                },
                'Role granted',
              )
            }
          >
            <RolePicker />
            <PlacePicker />
            <Checkbox name="includeDescendants" label="Include child organisations" hint="Only for roles over a whole organisation." />
            <Field label="Last day" hint="Leave empty for no end date.">
              <Input name="expiresAt" type="date" />
            </Field>
          </FormDialog>
        ) : null
      }
    >
      {roles.length ? (
        <ul className="divide-y divide-line">
          {roles.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="font-medium">{r.role.name}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                  <OrgName org={r.organisation} />
                  {[r.department?.name, r.team?.name].filter(Boolean).join(', ')}
                  {r.includeDescendants ? 'and its child organisations' : ''}
                  {r.expiresAt ? `until ${formatDateTime(r.expiresAt)}` : ''}
                </p>
              </div>
              {p.actions.assignRoles ? (
                <ConfirmButton
                  trigger="Remove"
                  label={`Remove role ${r.role.name}`}
                  title={`Remove ${r.role.name}?`}
                  description="They lose this access immediately."
                  confirm="Remove role"
                  onConfirm={() => act(`/roles/${r.id}`, 'DELETE', undefined, 'Role removed')}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No roles. This person can only see their own account." />
      )}
    </Panel>
  );
}
