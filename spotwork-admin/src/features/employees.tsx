'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, label } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { CallButtons } from '@/shared/chat/call-window';
import { MessageButton } from '@/shared/chat/start';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Avatar, Badge, OrgName, PageHeader, Panel, statusTone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { OrgChart } from '@/shared/work/org-chart';
import { ViewSwitch } from '@/shared/work/timeline';
import { everyPage, ExportButton } from './export';
import { PlacePicker, RolePicker } from './pickers';
import { useWorkFilters, WorkFilters } from './work-filters';

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'GUEST'];
export const WORK_MODES = ['ONSITE', 'HYBRID', 'REMOTE'];
export const options = (values: string[]) =>
  values.map((v) => (
    <option key={v} value={v}>
      {label(v)}
    </option>
  ));

const VIEWS = [{ name: 'List', href: '/employees' }, { name: 'Chart', href: '/employees?view=chart' }];

export function EmployeesChart() {
  return (
    <>
      <PageHeader title="Teams & Employees" description="Who reports to whom. Change it on someone’s own page." actions={<ViewSwitch views={VIEWS} current="Chart" />} />
      <OrgChart personHref={(id) => `/employees/${id}`} />
    </>
  );
}

export function Employees() {
  const can = useCan();
  const { organisationId, departmentId } = useWorkFilters();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = `${organisationId}|${departmentId}|${term}|${status}`;
  const page = paging.key === key ? paging.page : 1;
  const people = useQuery({
    queryKey: ['employees', { organisationId, departmentId, term, status, page }],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { organisationId, departmentId, search: term, status, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader
        title="Teams & Employees"
        description="Everyone who works here, and where."
        actions={
          <>
            <ViewSwitch views={VIEWS} current="List" />
            <ExportButton
              name="employees"
              head={['Staff number', 'Name', 'Job title', 'Email', 'Organisation', 'Department', 'Team', 'Status']}
              rows={async () =>
                (await everyPage<Schemas['EmployeeSummaryDto']>('/employees', { organisationId, departmentId, search: term, status })).map((p) => {
                  const at = p.memberships[0];
                  return [p.staffNumber, fullName(p), p.jobTitle, p.email, at?.organisation.name, at?.department?.name, at?.team?.name, p.status && label(p.status)];
                })
              }
            />
            {can('employee.manage') && can('role.assign') ? <Invite organisationId={organisationId} /> : null}
          </>
        }
      />
      <div className="mb-4">
        <WorkFilters />
      </div>
      <Panel>
        <div className="grid gap-4 border-b border-line p-5 sm:grid-cols-[1fr_12rem]">
          <Field label="Find someone">
            <Input type="search" placeholder="Name, job title, email or staff number" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <Field label="Account status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any</option>
              {options(['ACTIVE', 'INVITED', 'SUSPENDED', 'DEACTIVATED'])}
            </Select>
          </Field>
        </div>
        <QueryView query={people} rows={8}>
          {(data) =>
            data.items.length ? (
              <>
                <Table caption="Employees" head={['Name', 'Staff number', 'Organisation', 'Department and team', 'Status', 'Contact']}>
                  {data.items.map((p) => {
                    const at = p.memberships[0];
                    return (
                      <tr key={p.id}>
                        <td className="min-w-60">
                          <Link href={`/employees/${p.id}`} className="flex items-center gap-3 rounded">
                            <Avatar person={p} />
                            <span>
                              <span className="block font-medium text-primary underline">{fullName(p)}</span>
                              <span className="block text-sm text-muted">{p.jobTitle}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="whitespace-nowrap tabular-nums">{p.staffNumber}</td>
                        <td className="whitespace-nowrap">{at ? <OrgName org={at.organisation} /> : null}</td>
                        <td>{[at?.department?.name, at?.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}</td>
                        <td>{p.status ? <Badge tone={statusTone(p.status)}>{label(p.status)}</Badge> : null}</td>
                        <td>
                          {p.status === 'ACTIVE' ? (
                            <div className="flex">
                              <MessageButton userId={p.id} name={fullName(p)} icon />
                              <CallButtons userId={p.id} name={fullName(p)} />
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </Table>
                <Pager {...data} noun={['person', 'people']} onPage={(n) => setPaging({ key, page: n })} />
              </>
            ) : (
              <EmptyState title="Nobody matches these filters." />
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}

export function Invite({ organisationId, ...opened }: { organisationId: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const queries = useQueryClient();
  const router = useRouter();
  return (
    <FormDialog
      {...opened}
      variant="primary"
      trigger={<><Plus aria-hidden /> Invite employee</>}
      title="Invite an employee"
      description="They receive an email with a link to choose a password. You can also give them the link yourself, from their page afterwards."
      submit="Send invitation"
      onSubmit={async (values) => {
        const result = await api<Schemas['InvitedEmployeeDto']>('/employees', { method: 'POST', body: given(values) });
        await queries.invalidateQueries({ queryKey: ['employees'] });
        toast(
          result.invitationSent
            ? `Invitation sent to ${result.employee.email}`
            : 'The account was created, but the email could not be sent. Resend it from their profile.',
        );
        router.push(`/employees/${result.employee.id}`);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name">
          <Input name="firstName" required maxLength={80} />
        </Field>
        <Field label="Last name">
          <Input name="lastName" required maxLength={80} />
        </Field>
      </div>
      <Field label="Work email">
        <Input name="email" type="email" required maxLength={254} />
      </Field>
      <Field label="Job title">
        <Input name="jobTitle" required minLength={2} maxLength={120} />
      </Field>
      <PlacePicker defaultOrganisationId={organisationId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <RolePicker />
        <Field label="The role applies to">
          <Select name="roleScope">
            <option value="ORGANISATION">The whole organisation</option>
            <option value="DEPARTMENT">Their department</option>
            <option value="TEAM">Their team</option>
          </Select>
        </Field>
        <Field label="Employment">
          <Select name="employmentType">{options(EMPLOYMENT_TYPES)}</Select>
        </Field>
        <Field label="Works">
          <Select name="workMode">{options(WORK_MODES)}</Select>
        </Field>
        <Field label="Start date">
          <Input name="startDate" type="date" />
        </Field>
        <PersonPicker name="managerId" label="Reports to" />
      </div>
    </FormDialog>
  );
}
