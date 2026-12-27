'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { describeDevice, formatDateTime, label } from '@/shared/lib/format';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Checkbox } from '@/shared/ui/form';
import { Badge, PageHeader, Panel } from '@/shared/ui/primitives';
import { LoadMore } from './load-more';
import { useLog } from './use-log';

const REASONS: Record<string, string> = {
  ok: 'Signed in',
  wrong_password: 'Wrong password',
  wrong_code: 'Wrong or reused code',
  unknown_account: 'No such account',
  locked: 'Account locked',
  inactive: 'Account not active',
  not_admin: 'No portal access',
};

export function Security() {
  const [failedOnly, setFailedOnly] = useState(false);
  const summary = useQuery({ queryKey: ['security-summary'], queryFn: () => api<Schemas['SecuritySummaryDto']>('/security/summary') });
  const sessions = useLog<Schemas['ActiveSessionDto']>('/security/sessions');
  const attempts = useLog<Schemas['LoginAttemptDto']>('/security/login-attempts', { failedOnly: failedOnly || undefined });
  return (
    <>
      <PageHeader title="Security" />
      <div className="grid gap-6">
        <Panel>
          <QueryView query={summary} rows={1}>
            {(s) => (
              <dl className="grid gap-px overflow-hidden rounded-lg bg-line sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ['Active sessions', s.activeSessions],
                    ['Failed sign-ins, last 24 hours', s.failedSignIns24h],
                    ['Locked accounts', s.lockedAccounts],
                    ['Accounts with MFA', `${s.accountsWithMfa} of ${s.activeAccounts}`],
                  ] as const
                ).map(([name, value]) => (
                  <div key={name} className="flex flex-col-reverse justify-end bg-surface p-5">
                    <dt className="text-sm text-muted">{name}</dt>
                    <dd className="text-2xl font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </QueryView>
        </Panel>
        <Panel title="Active sessions">
          <QueryView query={sessions}>
            {(rows) => (
              <Table caption="Active sessions" head={['Person', 'Application', 'Device', 'Address', 'Last active', 'MFA']}>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">
                      <Link href={`/employees/${s.userId}`} className="font-medium text-primary underline">
                        {s.name}
                      </Link>{' '}
                      {s.current ? <Badge tone="good">You</Badge> : null}
                    </td>
                    <td className="whitespace-nowrap">{label(s.client)}</td>
                    <td className="whitespace-nowrap">{describeDevice(s.userAgent)}</td>
                    <td className="whitespace-nowrap">{s.ip}</td>
                    <td className="whitespace-nowrap">{formatDateTime(s.rotatedAt)}</td>
                    <td>{s.mfaVerified ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </Table>
            )}
          </QueryView>
          <LoadMore query={sessions} />
        </Panel>
        <Panel
          title="Sign-in attempts"
          actions={<Checkbox label="Failed only" checked={failedOnly} onChange={(e) => setFailedOnly(e.target.checked)} />}
        >
          <QueryView query={attempts}>
            {(rows) =>
              rows.length ? (
                <Table caption="Sign-in attempts" head={['When', 'Email', 'Result', 'Application', 'Device', 'Address']}>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                      <td>{a.email}</td>
                      <td>
                        <Badge tone={a.succeeded ? 'good' : 'bad'}>{REASONS[a.reason] ?? a.reason}</Badge>
                      </td>
                      <td className="whitespace-nowrap">{label(a.client)}</td>
                      <td className="whitespace-nowrap">{describeDevice(a.userAgent)}</td>
                      <td className="whitespace-nowrap">{a.ip}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <EmptyState title="No attempts recorded." />
              )
            }
          </QueryView>
          <LoadMore query={attempts} />
        </Panel>
      </div>
    </>
  );
}
