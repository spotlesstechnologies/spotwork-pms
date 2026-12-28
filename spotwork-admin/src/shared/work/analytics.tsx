'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChartNoAxesColumn, Download } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, download, type Schemas } from '../lib/api';
import { formatDate, fullName, plural } from '../lib/format';
import { fileName, saveFile } from '../lib/save-file';
import { useCan } from '../lib/session';
import { useOrganisationFilter, useOrganisations } from '../shell/app-shell';
import { EmptyState, QueryView, Table } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Select } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Badge, Button, PageHeader, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';
import type { AnalyticsView } from './analytics-views';
import { FigureChart } from './figure-chart';
import { ViewSwitch } from './timeline';

type Metric = Schemas['MetricDto'];
type MetricKey = Schemas['MetricKey'];
type Settings = Schemas['ReportSettingsDto'];
type Result = Schemas['ReportResultDto'];
type Dimension = Schemas['ReportDimension'];

const VIEWS: Record<AnalyticsView, { name: string; href: string; about: string }> = {
  overview: { name: 'Overview', href: '/analytics', about: 'How work is moving, from the records you may see.' },
  build: { name: 'Build a report', href: '/analytics?view=build', about: 'Choose figures, how to divide them, and for whom. Save it or take it with you.' },
  forecast: { name: 'Forecast', href: '/analytics?view=forecast', about: 'When open work would be finished if it went on as in the last eight weeks. An estimate, not a promise.' },
};
const PERIODS: [Schemas['ReportPeriod'], string][] = [
  ['THIS_WEEK', 'This week'],
  ['LAST_WEEK', 'Last week'],
  ['THIS_MONTH', 'This month'],
  ['LAST_MONTH', 'Last month'],
  ['LAST_30_DAYS', 'Last 30 days'],
  ['LAST_12_WEEKS', 'Last 12 weeks'],
  ['THIS_QUARTER', 'This quarter'],
  ['LAST_QUARTER', 'Last quarter'],
  ['THIS_YEAR', 'This year'],
];
const DIMENSIONS: Record<Dimension, string> = { TOTAL: 'Not divided', WEEK: 'Week', MONTH: 'Month', ORGANISATION: 'Organisation', DEPARTMENT: 'Department', PROJECT: 'Project', PERSON: 'Person' };

export function writeFigure(value: number | null, unit: Schemas['MetricUnit']): string {
  if (value === null) return 'Not known';
  const n = value.toLocaleString('en-GB');
  return unit === 'PERCENT' ? `${n}%` : unit === 'DAYS' ? `${n} ${value === 1 ? 'day' : 'days'}` : unit === 'HOURS' ? `${n} h` : n;
}

const useMetrics = () => useQuery({ queryKey: ['analytics', 'metrics'], queryFn: () => api<Schemas['MetricListDto']>('/analytics/metrics'), staleTime: 600_000 });
const useReport = (settings: Settings, enabled = true) =>
  useQuery({
    queryKey: ['analytics', 'run', settings],
    queryFn: () => api<Result>('/analytics/run', { method: 'POST', body: settings }),
    placeholderData: keepPreviousData,
    enabled,
  });

export function Analytics({ view, projectHref }: { view: AnalyticsView; projectHref: (project: { id: string }) => string }) {
  return (
    <>
      <PageHeader title="Reports and analytics" description={VIEWS[view].about} actions={<ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />} />
      {view === 'build' ? <Builder /> : view === 'forecast' ? <Forecast projectHref={projectHref} /> : <Overview />}
    </>
  );
}

// ---- overview

const NOW: MetricKey[] = ['OPEN_TASKS', 'OVERDUE_TASKS', 'BLOCKED_TASKS', 'PEOPLE'];
const OVER_TIME: MetricKey[] = ['TASKS_FINISHED', 'ON_TIME_RATE', 'DAYS_TO_FINISH', 'REPORT_RATE', 'HOURS_LOGGED', 'LEAVE_DAYS', 'REQUESTS_DECIDED', 'DAYS_TO_DECIDE'];

function Overview() {
  const metrics = useMetrics();
  return (
    <QueryView query={metrics} rows={8}>
      {({ items }) => {
        const may = (keys: MetricKey[]) => keys.filter((k) => items.some((m) => m.key === k));
        return <OverviewFigures now={may(NOW)} overTime={may(OVER_TIME)} />;
      }}
    </QueryView>
  );
}

function OverviewFigures({ now, overTime }: { now: MetricKey[]; overTime: MetricKey[] }) {
  const organisationId = useOrganisationFilter() || undefined;
  const [by, setBy] = useState<'WEEK' | 'MONTH'>('WEEK');
  const period = by === 'WEEK' ? 'LAST_12_WEEKS' : 'THIS_YEAR';
  const standing = useReport({ metrics: now, by: 'TOTAL', period, organisationId });
  // Six at most in one report.
  const first = useReport({ metrics: overTime.slice(0, 4), by, period, organisationId });
  const rest = useReport({ metrics: overTime.slice(4), by, period, organisationId }, overTime.length > 4);
  return (
    <div className="grid grid-cols-1 gap-5">
      <QueryView query={standing} rows={2}>
        {(r) => (
          <Panel title="As things stand now">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-[inherit] bg-line lg:grid-cols-4">
              {r.columns.map((c, i) => (
                <div key={c.key} className="bg-surface p-5">
                  <dt className="text-sm text-muted">{c.name}</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums">{writeFigure(r.totals[i]!, c.unit)}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </QueryView>
      <Panel
        title={by === 'WEEK' ? 'Week by week' : 'Month by month'}
        note={by === 'WEEK' ? 'the last twelve weeks' : 'this year'}
        actions={
          <div role="group" aria-label="Divide by" className="flex gap-1">
            {(['WEEK', 'MONTH'] as const).map((d) => (
              <Button key={d} size="sm" variant={by === d ? 'primary' : 'secondary'} aria-pressed={by === d} onClick={() => setBy(d)}>
                {DIMENSIONS[d]}
              </Button>
            ))}
          </div>
        }
      >
        <QueryView query={first} rows={8}>
          {(a) => (
            <div className="grid gap-5 p-5">
              <div className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
                <Charts result={a} />
                {rest.data ? <Charts result={rest.data} /> : null}
              </div>
              <p className="text-sm text-muted">The {by === 'WEEK' ? 'week' : 'month'} on the right is not over yet. These figures describe the work, not how good it was or how hard.</p>
              <details className="min-w-0 text-sm">
                <summary className="w-fit cursor-pointer font-medium text-primary underline">Show as a table</summary>
                <div className="mt-2 grid gap-4">
                  <div className="rounded-md border border-line">
                    <ResultTable result={a} />
                  </div>
                  {rest.data ? (
                    <div className="rounded-md border border-line">
                      <ResultTable result={rest.data} />
                    </div>
                  ) : null}
                </div>
              </details>
            </div>
          )}
        </QueryView>
      </Panel>
      <Definitions metrics={[...(standing.data?.columns ?? []), ...(first.data?.columns ?? []), ...(rest.data?.columns ?? [])]} />
    </div>
  );
}

const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });

/** One small chart for each figure, because their units differ. */
function Charts({ result: r }: { result: Result }) {
  const short = r.by === 'WEEK' ? shortDay : shortMonth;
  return r.columns.map((c, i) => (
    <figure key={c.key} className="grid min-w-0 grid-cols-1 gap-2">
      <figcaption className="text-sm font-medium">
        {c.name}
        {r.totals[i] === null ? null : <span className="font-normal text-muted">, {writeFigure(r.totals[i]!, c.unit)} overall</span>}
      </figcaption>
      <FigureChart title={c.name} write={(v) => writeFigure(v, c.unit)} points={r.rows.map((row) => ({ key: row.key, short: short.format(new Date(row.key)), name: row.label, value: row.values[i]! }))} />
    </figure>
  ));
}

const Definitions = ({ metrics }: { metrics: Metric[] }) => (
  <Panel title="How each figure is worked out">
    <dl className="grid gap-x-8 gap-y-4 p-5 lg:grid-cols-2">
      {metrics.map((m) => (
        <div key={m.key}>
          <dt className="font-medium">{m.name}</dt>
          <dd className="text-sm text-muted">{m.about}</dd>
        </div>
      ))}
    </dl>
  </Panel>
);

function ResultTable({ result: r }: { result: Result }) {
  return (
    <Table caption="Report" head={[r.by === 'TOTAL' ? ' ' : DIMENSIONS[r.by], ...r.columns.map((c) => c.name)]}>
      {r.rows.map((row) => (
        <tr key={row.key || 'none'}>
          <th scope="row" className="min-w-44 px-4 py-3 font-medium">
            {row.label}
          </th>
          {row.values.map((v, i) => (
            <td key={r.columns[i]!.key} className={v === null ? 'text-muted' : 'tabular-nums'}>
              {writeFigure(v, r.columns[i]!.unit)}
            </td>
          ))}
        </tr>
      ))}
      {r.by === 'TOTAL' ? null : (
        <tr className="bg-canvas font-semibold">
          <th scope="row" className="px-4 py-3">
            Overall
          </th>
          {r.totals.map((v, i) => (
            <td key={r.columns[i]!.key} className="tabular-nums">
              {writeFigure(v, r.columns[i]!.unit)}
            </td>
          ))}
        </tr>
      )}
    </Table>
  );
}

// ---- report builder

const START: Settings = { metrics: ['TASKS_FINISHED', 'ON_TIME_RATE'], by: 'PROJECT', period: 'LAST_30_DAYS' };

function Builder() {
  const metrics = useMetrics();
  const queries = useQueryClient();
  const saved = useQuery({ queryKey: ['analytics', 'reports'], queryFn: () => api<Schemas['SavedReportListDto']>('/analytics/reports') });
  const [settings, setSettings] = useState(START);
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = saved.data?.items.find((s) => s.id === openId);
  const store = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    const report = await api<Schemas['SavedReportDto'] | undefined>(`/analytics/reports${path}`, { method, body });
    await queries.invalidateQueries({ queryKey: ['analytics', 'reports'] });
    setOpenId(report?.id ?? null);
    toast(done);
  };
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="grid grid-cols-1 gap-5">
        <QueryView query={metrics}>{({ items }) => <Choices metrics={items} settings={settings} onChange={setSettings} />}</QueryView>
        <Panel title="Saved reports">
          <QueryView query={saved} rows={2}>
            {({ items }) =>
              items.length ? (
                <ul aria-label="Saved reports" className="divide-y divide-line">
                  {items.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        aria-pressed={s.id === openId}
                        className="grid w-full gap-0.5 px-4 py-3 text-left -outline-offset-2! hover:bg-canvas aria-pressed:bg-primary-soft"
                        onClick={() => {
                          setOpenId(s.id);
                          setSettings(s.settings);
                        }}
                      >
                        <span className="font-medium">{s.name}</span>
                        <span className="text-sm text-muted">{s.canEdit ? (s.shared ? 'Yours, shared' : 'Yours') : `From ${s.owner ? fullName(s.owner) : 'a former colleague'}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="None yet.">Save one to come back to it.</EmptyState>
              )
            }
          </QueryView>
        </Panel>
      </div>
      <Shown
        settings={settings}
        title={opened?.name ?? 'Report'}
        actions={
          <>
            {opened?.canEdit ? (
              <>
                <ConfirmButton trigger="Delete" label="Delete this saved report" title={`Delete “${opened.name}”?`} description="The figures themselves are not affected." confirm="Delete" onConfirm={() => store(`/${opened.id}`, 'DELETE', undefined, 'Report deleted')} />
                <Button size="sm" variant="secondary" onClick={() => void store(`/${opened.id}`, 'PATCH', { settings }, 'Report saved')}>
                  Save changes
                </Button>
              </>
            ) : null}
            <FormDialog trigger={opened ? 'Save as' : 'Save'} title="Save this report" description="It keeps what to show, and works out the figures anew each time." submit="Save report" onSubmit={(v, data) => store('', 'POST', { name: v.name, settings, shared: data.has('shared') }, 'Report saved')}>
              <Field label="Name">
                <Input name="name" required maxLength={120} />
              </Field>
              <Checkbox name="shared" label="Share it with others who build reports" hint="They see only the figures they may see themselves." />
            </FormDialog>
          </>
        }
      />
    </div>
  );
}

function Choices({ metrics, settings: s, onChange }: { metrics: Metric[]; settings: Settings; onChange: (settings: Settings) => void }) {
  const can = useCan();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const departments = useQuery({ queryKey: ['departments', { organisationId: undefined }], queryFn: () => api<Schemas['DepartmentDto'][]>('/departments'), enabled: can('department.read') });
  const projects = useQuery({ queryKey: ['projects', 'choices'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { pageSize: 100 } }) });
  const people = useQuery({ queryKey: ['employees', 'picker', { organisationId: undefined }], queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { pageSize: 100 } }), enabled: can('employee.read') });
  const chosen = metrics.filter((m) => s.metrics.includes(m.key));
  // Only what suits every chosen figure.
  const ways = (Object.keys(DIMENSIONS) as Dimension[]).filter((d) => chosen.every((m) => m.by.includes(d)));
  const forProject = chosen.every((m) => m.by.includes('PROJECT'));
  const set = (change: Partial<Settings>) => {
    const next = { ...s, ...change };
    const picked = metrics.filter((m) => next.metrics.includes(m.key));
    if (!picked.every((m) => m.by.includes(next.by))) next.by = 'ORGANISATION';
    if (!picked.every((m) => m.by.includes('PROJECT'))) next.projectId = null;
    onChange(next);
  };
  const filter = (name: string, key: 'organisationId' | 'departmentId' | 'projectId' | 'personId', all: string, options: { id: string; name: string }[], more: Partial<Settings> = {}) => (
    <Field label={name}>
      <Select value={s[key] ?? ''} onChange={(e) => set({ ...more, [key]: e.target.value || null })}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </Field>
  );
  return (
    <Panel title="What to show">
      <div className="grid gap-5 p-4">
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Figures, up to six</legend>
          {metrics.map((m) => {
            const on = s.metrics.includes(m.key);
            return (
              <Checkbox
                key={m.key}
                label={m.name}
                checked={on}
                disabled={on ? s.metrics.length === 1 : s.metrics.length === 6}
                onChange={() => set({ metrics: on ? s.metrics.filter((k) => k !== m.key) : metrics.filter((x) => x.key === m.key || s.metrics.includes(x.key)).map((x) => x.key) })}
              />
            );
          })}
        </fieldset>
        <Field label="One row for each">
          <Select value={s.by} onChange={(e) => set({ by: e.target.value as Dimension })}>
            {ways.map((d) => (
              <option key={d} value={d}>
                {DIMENSIONS[d]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Period">
          <Select value={s.period} onChange={(e) => set({ period: e.target.value as Settings['period'], ...(e.target.value === 'CUSTOM' ? {} : { from: null, to: null }) })}>
            {PERIODS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
            <option value="CUSTOM">From and to</option>
          </Select>
        </Field>
        {s.period === 'CUSTOM' ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From">
              <Input type="date" value={s.from ?? ''} onChange={(e) => set({ from: e.target.value || null })} />
            </Field>
            <Field label="To">
              <Input type="date" value={s.to ?? ''} onChange={(e) => set({ to: e.target.value || null })} />
            </Field>
          </div>
        ) : null}
        {filter('Company', 'organisationId', 'All of them', organisations, { departmentId: null })}
        {departments.data?.length ? filter('Department', 'departmentId', 'All of them', departments.data.filter((d) => !d.archived && (!s.organisationId || d.organisationId === s.organisationId)).map((d) => ({ id: d.id, name: `${d.name}, ${d.organisationName}` }))) : null}
        {forProject ? filter('Project', 'projectId', 'All of them', projects.data?.items ?? []) : null}
        {people.data?.items.length ? filter('Person', 'personId', 'Everyone', people.data.items.map((p) => ({ id: p.id, name: fullName(p) }))) : null}
      </div>
    </Panel>
  );
}

const FORMATS: Schemas['ExportFormat'][] = ['XLSX', 'CSV', 'PDF'];
const FORMAT_NAMES: Record<Schemas['ExportFormat'], string> = { XLSX: 'Excel (.xlsx)', CSV: 'Text for any spreadsheet (.csv)', PDF: 'PDF, to read or print (.pdf)' };

function Shown({ settings, title, actions }: { settings: Settings; title: string; actions: React.ReactNode }) {
  const ready = settings.period !== 'CUSTOM' || Boolean(settings.from && settings.to);
  const report = useReport(settings, ready);
  const r = report.data;
  return (
    <Panel
      title={title}
      icon={ChartNoAxesColumn}
      note={r ? `${formatDate(r.from)} to ${formatDate(r.to)}` : undefined}
      actions={
        <div className="flex flex-wrap gap-2">
          {actions}
          <FormDialog
            trigger={<><Download aria-hidden /> Export</>}
            title="Export this report"
            description="A file with these figures and how they are worked out. The audit log says that you took it."
            submit="Export"
            onSubmit={async (v) => {
              const format = v.format as Schemas['ExportFormat'];
              saveFile(await download('/analytics/export', { method: 'POST', body: { format, title: v.title, settings } }), fileName(v.title ?? '', format.toLowerCase()));
            }}
          >
            <Field label="Title">
              <Input name="title" required maxLength={120} defaultValue={title} />
            </Field>
            <Field label="Format">
              <Select name="format">
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {FORMAT_NAMES[f]}
                  </option>
                ))}
              </Select>
            </Field>
          </FormDialog>
        </div>
      }
    >
      {!ready ? (
        <EmptyState title="Choose the first and the last day." />
      ) : report.isError ? (
        <div className="p-5">
          <FormError error={report.error} />
        </div>
      ) : (
        <QueryView query={report} rows={6}>
          {(data) =>
            data.rows.length ? (
              <div aria-busy={report.isPlaceholderData} className={report.isPlaceholderData ? 'opacity-60' : undefined}>
                {data.by === 'TOTAL' ? null : (
                  <div className="border-b border-line p-5">
                    {data.by === 'WEEK' || data.by === 'MONTH' ? (
                      <div className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
                        <Charts result={data} />
                      </div>
                    ) : (
                      <Ranked result={data} />
                    )}
                  </div>
                )}
                <ResultTable result={data} />
                {data.truncated ? <p className="border-t border-line px-5 py-3 text-sm text-muted">Only the first {data.rows.length} rows are shown. Narrow it down to see the rest.</p> : null}
                <dl className="grid gap-3 border-t border-line p-5 text-sm">
                  {data.columns.map((c) => (
                    <div key={c.key}>
                      <dt className="font-medium">{c.name}</dt>
                      <dd className="text-muted">{c.about}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : (
              <EmptyState title="There is nothing to show for this choice." />
            )
          }
        </QueryView>
      )}
    </Panel>
  );
}

/** The first figure, side by side. People are listed by name, so that it does not read as a contest. */
function Ranked({ result: r }: { result: Result }) {
  const [c] = r.columns;
  const rows = r.rows.filter((x) => x.values[0] !== null);
  const shown = (r.by === 'PERSON' ? [...rows].sort((a, b) => a.label.localeCompare(b.label)) : rows).slice(0, 12);
  const most = Math.max(1, ...shown.map((x) => x.values[0]!));
  if (!c || !shown.length) return <p className="text-muted">Nothing is known for the first figure.</p>;
  return (
    <figure>
      <figcaption className="mb-3 text-sm font-medium">
        {c.name}
        {rows.length > shown.length ? <span className="font-normal text-muted">, the first {shown.length} of {rows.length}</span> : null}
      </figcaption>
      <ul className="grid gap-2.5">
        {shown.map((x) => (
          <li key={x.key || 'none'} title={`${x.label}: ${writeFigure(x.values[0]!, c.unit)}`} className="grid grid-cols-[minmax(5rem,14rem)_minmax(0,1fr)_5.5rem] items-center gap-3">
            <span className="truncate">{x.label}</span>
            <span aria-hidden className="h-4">
              <span className="block h-full min-w-px rounded-r bg-series-1" style={{ width: `${(x.values[0]! / most) * 100}%` }} />
            </span>
            <span className="text-right text-sm font-medium tabular-nums">{writeFigure(x.values[0]!, c.unit)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

// ---- forecast

function Forecast({ projectHref }: { projectHref: (project: { id: string }) => string }) {
  const organisationId = useOrganisationFilter();
  const forecast = useQuery({ queryKey: ['analytics', 'forecast', { organisationId }], queryFn: () => api<Schemas['ForecastListDto']>('/analytics/forecast', { query: { organisationId } }) });
  return (
    <Panel title="Open projects" note={forecast.data ? plural(forecast.data.total, 'project') : undefined}>
      <QueryView query={forecast} rows={6}>
        {({ items }) =>
          items.length ? (
            <>
              <Table caption="Forecast" head={['Project', 'Open tasks', 'Finished in a week', 'Added in a week', 'Would be finished', 'Due', 'Outlook']}>
                {items.map((f) => (
                  <tr key={f.projectId}>
                    <td className="min-w-48">
                      <Link href={projectHref({ id: f.projectId })} className="font-medium text-primary underline-offset-2 hover:underline">
                        {f.name}
                      </Link>
                    </td>
                    <td className="tabular-nums">{f.openTasks}</td>
                    <td className="tabular-nums">{f.finishedPerWeek}</td>
                    <td className="tabular-nums">{f.addedPerWeek}</td>
                    <td className="min-w-48">{when(f)}</td>
                    <td className="whitespace-nowrap">{f.dueDate ? formatDate(f.dueDate) : 'Not set'}</td>
                    <td>
                      <Outlook of={f} />
                    </td>
                  </tr>
                ))}
              </Table>
              <p className="border-t border-line px-5 py-4 text-sm text-muted">
                Each week counts the tasks finished in it. The earlier date takes the pace of the better weeks, the later one that of the poorer weeks. Tasks differ in size and new ones keep arriving, so read this as a question to ask, not as an answer.
              </p>
            </>
          ) : (
            <EmptyState title="No open project has open tasks." />
          )
        }
      </QueryView>
    </Panel>
  );
}

type OneForecast = Schemas['ForecastDto'];
function when(f: OneForecast): string {
  if (f.tooLittleHistory) return 'Too little was finished lately to say';
  if (!f.earliest) return 'Not at this pace';
  if (!f.latest) return `${formatDate(f.earliest)} at the earliest`;
  return f.earliest === f.latest ? `About ${formatDate(f.earliest)}` : `${formatDate(f.earliest)} to ${formatDate(f.latest)}`;
}
function Outlook({ of: f }: { of: OneForecast }) {
  if (f.tooLittleHistory || !f.dueDate) return <Badge>Not known</Badge>;
  if (f.earliest && f.latest && f.latest <= f.dueDate) return <Badge tone="good">In time</Badge>;
  if (f.earliest && f.earliest <= f.dueDate) return <Badge tone="warn">Could be late</Badge>;
  return <Badge tone="bad">Likely late</Badge>;
}
