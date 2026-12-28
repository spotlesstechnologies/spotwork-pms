'use client';

import { useState } from 'react';
import type { Schemas } from '@/shared/lib/api';
import { formatDateTime } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Field, Select } from '@/shared/ui/form';
import { PageHeader, Panel } from '@/shared/ui/primitives';
import { ExportButton, wholeLog } from './export';
import { LoadMore } from './load-more';
import { useLog } from './use-log';

const GROUPS: [prefix: string, name: string][] = [
  ['employee.', 'Employees'],
  ['membership.', 'Positions'],
  ['role.', 'Roles'],
  ['organisation.', 'Organisations'],
  ['department.', 'Departments'],
  ['team.', 'Teams'],
  ['project.', 'Projects'],
  ['session.', 'Sessions'],
  ['account.', 'Account locks'],
  ['password.', 'Passwords'],
  ['invitation.', 'Invitations'],
];

export function AuditLog() {
  const organisationId = useOrganisationFilter();
  const [action, setAction] = useState('');
  const log = useLog<Schemas['AuditEntryDto']>('/audit-logs', { organisationId, action });
  return (
    <>
      <PageHeader title="Audit log" description="Every administrative change and every view of someone's employment details. Entries cannot be edited or deleted."
        actions={
          <ExportButton
            name="audit-log"
            head={['When', 'Who', 'Action', 'Organisation']}
            rows={async () => (await wholeLog<Schemas['AuditEntryDto']>('/audit-logs', { organisationId, action })).map((r) => [formatDateTime(r.createdAt), r.actorEmail ?? 'System', sentence(r.action), r.organisationName])}
          />
        }
      />
      <Panel>
        <div className="border-b border-line p-5">
          <Field label="Show" className="max-w-xs">
            <Select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">Everything</option>
              {GROUPS.map(([prefix, name]) => (
                <option key={prefix} value={prefix}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <QueryView query={log} rows={8}>
          {(rows) =>
            rows.length ? (
              <Table caption="Audit log" head={['When', 'Who', 'Action', 'Organisation', 'Details']}>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td>{r.actorEmail ?? 'System'}</td>
                    <td className="whitespace-nowrap">{sentence(r.action)}</td>
                    <td className="whitespace-nowrap">{r.organisationName}</td>
                    <td className="text-sm">
                      {Object.keys(r.metadata).length || r.resourceId ? (
                        <details>
                          <summary className="cursor-pointer text-primary">Show</summary>
                          <pre className="mt-2 max-w-md font-mono text-xs whitespace-pre-wrap">
                            {JSON.stringify({ [r.resourceType]: r.resourceId, address: r.ip, ...r.metadata }, null, 2)}
                          </pre>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="Nothing is recorded for this choice." />
            )
          }
        </QueryView>
        <LoadMore query={log} />
      </Panel>
    </>
  );
}

/** "employee.details_viewed" becomes "Employee details viewed". */
const sentence = (action: string) => {
  const words = action.replace(/[._]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
