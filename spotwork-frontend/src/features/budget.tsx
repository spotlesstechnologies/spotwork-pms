'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDate, formatMoney, fullName, label } from '@/shared/lib/format';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { useRefreshWork } from '@/shared/work/task-form';

type Project = Schemas['ProjectDto'];
type BudgetDto = Schemas['BudgetDto'];
type Currency = Schemas['Currency'];
const CATEGORIES = ['PEOPLE', 'SERVICES', 'SOFTWARE', 'EQUIPMENT', 'MARKETING', 'TRAVEL', 'OTHER'] as const;

const amounts = (v: FormValues) => ({ ...v, amount: Number(v.amount) });

/** Shown to managers only. The API refuses everyone else. */
export function Budget({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const budget = useQuery({ queryKey: ['budget', p.id], queryFn: () => api<BudgetDto>(`/projects/${p.id}/budget`) });
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}/budget${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <QueryView query={budget}>
      {(b) => (
        <div className="grid gap-6">
          <Panel
            title="Budget"
            actions={
              p.archived ? null : (
                <FormDialog
                  trigger={b.currency ? 'Change budget' : 'Set budget'}
                  title={b.currency ? 'Change the budget' : 'Set a budget'}
                  description="Only the managers of this project can see its budget and costs."
                  submit="Save budget"
                  onSubmit={(v) => save('', 'POST', amounts({ currency: b.currency ?? '', ...v }), 'Budget saved')}
                >
                  <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
                    <Field label="Currency" hint={b.costCount ? 'Fixed, because costs are recorded in it.' : undefined}>
                      <Select name="currency" defaultValue={b.currency ?? 'NGN'} disabled={b.costCount > 0}>
                        {(['NGN', 'USD', 'GBP', 'EUR'] as const).map((c) => (
                          <option key={c} value={c}>
                            {label(c)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <AmountField value={b.amount} />
                  </div>
                </FormDialog>
              )
            }
          >
            {b.currency && b.amount !== null && b.remaining !== null ? (
              <Summary budget={b} currency={b.currency} amount={b.amount} remaining={b.remaining} />
            ) : (
              <EmptyState title="No budget is set.">Set one to record what this project spends.</EmptyState>
            )}
          </Panel>
          {b.currency ? <Costs project={p} currency={b.currency} save={save} /> : null}
        </div>
      )}
    </QueryView>
  );
}

function Summary({ budget: b, currency, amount, remaining }: { budget: BudgetDto; currency: Currency; amount: number; remaining: number }) {
  const over = remaining < 0;
  const share = (b.spent / amount) * 100;
  // Rounding must not hide the last of the money, or claim it is gone.
  const percent = share > 0 && share < 1 ? 'less than 1%' : `${share < 100 ? Math.floor(share) : Math.ceil(share)}%`;
  const largest = Math.max(...b.byCategory.map((c) => c.amount));
  return (
    <>
      <dl className="grid gap-px border-b border-line bg-line sm:grid-cols-3">
        {([['Budget', amount], ['Spent', b.spent], [over ? 'Over budget by' : 'Left', Math.abs(remaining)]] as const).map(([name, value], i) => (
          <div key={name} className="bg-surface px-5 py-4">
            <dt className="text-sm text-muted">{name}</dt>
            <dd className={cn('text-2xl font-bold break-words tabular-nums', i === 2 && over && 'text-bad')}>{formatMoney(value, currency)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-5 p-5">
        <div className="grid gap-1.5">
          <p className="text-sm">{b.costCount ? `${percent} of the budget is spent.` : 'Nothing is spent yet.'}</p>
          <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-sunken">
            <span className={cn('block h-full', over ? 'bg-bad' : 'bg-primary')} style={{ width: `${Math.min(share, 100)}%` }} />
          </span>
        </div>
        {b.byCategory.length ? (
          <div>
            <h3 className="mb-2 text-sm font-medium">Where it went</h3>
            <ul className="grid gap-2">
              {b.byCategory.map((c) => (
                <li key={c.category} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr_10rem]">
                  <span>{label(c.category)}</span>
                  <span aria-hidden className="order-last block h-2 sm:order-none">
                    <span className="block h-full rounded-r bg-primary" style={{ width: `max(2px, ${(c.amount / largest) * 100}%)` }} />
                  </span>
                  <span className="tabular-nums sm:text-right">{formatMoney(c.amount, currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}

function Costs({ project: p, currency, save }: {
  project: Project;
  currency: Currency;
  save: (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const costs = useQuery({
    queryKey: ['budget', p.id, 'costs', page],
    queryFn: () => api<Schemas['CostPageDto']>(`/projects/${p.id}/budget/costs`, { query: { page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel
      title="Costs"
      actions={
        p.archived ? null : (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add cost</>}
            title="Add a cost"
            submit="Add cost"
            onSubmit={(v) => save('/costs', 'POST', amounts(v), 'Cost added')}
          >
            <CostFields />
          </FormDialog>
        )
      }
    >
      <QueryView query={costs}>
        {(data) =>
          data.total ? (
            <>
              <Table caption="Costs" head={['Date', 'What for', 'Kind', 'Amount', 'Added by', ...(p.archived ? [] : ['Actions'])]}>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap">{formatDate(c.spentOn)}</td>
                    <td className="min-w-52 break-words">{c.description}</td>
                    <td>{label(c.category)}</td>
                    <td className="whitespace-nowrap tabular-nums">{formatMoney(c.amount, currency)}</td>
                    <td className="whitespace-nowrap">{c.recordedBy ? fullName(c.recordedBy) : null}</td>
                    {p.archived ? null : (
                      <td>
                        <div className="flex gap-2">
                          <FormDialog
                            trigger="Edit"
                            label={`Edit ${c.description}`}
                            title="Edit cost"
                            submit="Save changes"
                            onSubmit={(v) => save(`/costs/${c.id}`, 'PATCH', amounts(v), 'Cost saved')}
                          >
                            <CostFields cost={c} />
                          </FormDialog>
                          <ConfirmButton
                            variant="ghost"
                            trigger="Delete"
                            label={`Delete ${c.description}`}
                            title="Delete this cost?"
                            description="It no longer counts as spent. The audit log keeps a record of it."
                            confirm="Delete cost"
                            onConfirm={() => save(`/costs/${c.id}`, 'DELETE', undefined, 'Cost deleted')}
                          />
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['cost', 'costs']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="No costs yet." />
          )
        }
      </QueryView>
    </Panel>
  );
}

function AmountField({ value }: { value?: number | null }) {
  return (
    <Field label="Amount">
      <Input type="number" name="amount" required min={0.01} max={999999999999.99} step={0.01} inputMode="decimal" defaultValue={value ?? undefined} />
    </Field>
  );
}

function CostFields({ cost: c }: { cost?: Schemas['CostDto'] }) {
  return (
    <>
      <Field label="What was it for?">
        <Input name="description" required minLength={2} maxLength={200} defaultValue={c?.description} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountField value={c?.amount} />
        <Field label="Spent on">
          <Input type="date" name="spentOn" required max={companyToday()} defaultValue={c?.spentOn.slice(0, 10) ?? companyToday()} />
        </Field>
        <Field label="Kind">
          <Select name="category" defaultValue={c?.category ?? 'SERVICES'}>
            {CATEGORIES.map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </>
  );
}
