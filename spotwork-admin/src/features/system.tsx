'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { QueryView } from '@/shared/ui/data';
import { Badge, Facts, Notice, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';

const STATES: Record<Schemas['CheckState'], [string, Tone]> = { OK: ['Works', 'good'], WARN: ['Look into it', 'warn'], BAD: ['Does not work', 'bad'], OFF: ['Not used', 'neutral'] };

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
            <Panel title="What runs in the background">
              <ul aria-label="Checks" className="divide-y divide-line">
                {s.checks.map((c) => (
                  <li key={c.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
                    <span>
                      <span className="font-medium">{c.name}</span> <span className="text-muted">{c.detail}</span>
                    </span>
                    <Badge tone={STATES[c.state][1]}>{STATES[c.state][0]}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="API" actions={<Badge tone={status.isError ? 'bad' : 'good'}>{status.isError ? 'Not responding' : 'Responding'}</Badge>}>
              <Facts
                items={[
                  ['Version', s.apiVersion],
                  ['Running for', duration(s.uptimeSeconds)],
                  ['Memory', `${s.memoryMb} MB`],
                  ['Node.js', s.nodeVersion],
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
