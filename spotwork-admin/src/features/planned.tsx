'use client';

import { PageHeader, Panel } from '@/shared/ui/primitives';
import { NoFinance } from './overview';

/** The owner wants this page, and nothing is behind it yet. It says so, and shows no figures. */
export function Finance() {
  return (
    <>
      <PageHeader title="Finance & Revenue" description="Financial reporting needs authorised, verified accounting records." />
      <div className="grid grid-cols-1 gap-3.5">
        <ul aria-label="Figures" className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          {['Group revenue', 'Operating expenses', 'Net financial result'].map((name) => (
            <li key={name} className="rounded-lg border border-line bg-surface p-4 shadow-card">
              <p className="text-sm font-semibold text-muted">{name}</p>
              <p className="mt-1 text-lg font-bold">Not connected</p>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          <Panel title="Revenue and expenses">
            <div className="p-4">
              <NoFinance />
            </div>
          </Panel>
          <Panel title="What works today">
            <div className="grid gap-3 p-4 text-sm">
              <p>Each project has its own budget and costs, typed in by its managers. They are in the workspace, on the page of the project.</p>
              <p className="text-muted">They are not added up here: they are not accounts, and they can be in different currencies.</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
