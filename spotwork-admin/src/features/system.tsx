'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { QueryView } from '@/shared/ui/data';
import { Badge, Facts, Notice, PageHeader, Panel } from '@/shared/ui/primitives';

function duration(seconds: number) {
  const [d, h, m] = [Math.floor(seconds / 86_400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60];
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export function System() {
  const status = useQuery({
    queryKey: ['system'],
    queryFn: () => api<Schemas['SystemStatusDto']>('/system/status'),
    refetchInterval: 30_000,
  });
  return (
    <>
      <PageHeader title="System health" description="Refreshes every 30 seconds." />
      <QueryView query={status}>
        {(s) => (
          <div className="grid gap-6">
            {status.isError ? (
              <Notice tone="bad" role="alert">
                The last check failed: {status.error.message} The values below may be out of date.
              </Notice>
            ) : null}
            {s.mailConfigured ? null : (
              <Notice tone="warn">Email is not configured. Invitations and password resets are written to a folder on the server instead.</Notice>
            )}
            <Panel title="API" actions={<Badge tone={status.isError ? 'bad' : 'good'}>{status.isError ? 'Not responding' : 'Responding'}</Badge>}>
              <Facts
                items={[
                  ['Version', s.apiVersion],
                  ['Running for', duration(s.uptimeSeconds)],
                  ['Memory', `${s.memoryMb} MB`],
                  ['Node.js', s.nodeVersion],
                  ['MFA for privileged access', s.mfaEnforced ? 'Enforced' : 'Not enforced'],
                ]}
              />
            </Panel>
            <Panel title="Database">
              <Facts
                items={[
                  ['PostgreSQL', s.databaseVersion],
                  ['Response time', `${s.databaseLatencyMs} ms`],
                  ['Size', `${s.databaseSizeMb} MB`],
                  ['Latest migration', s.latestMigration],
                ]}
              />
            </Panel>
          </div>
        )}
      </QueryView>
    </>
  );
}
