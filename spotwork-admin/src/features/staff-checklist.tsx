'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, fullName, plural } from '@/shared/lib/format';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { DueBadge, Handover, KINDS, StepNote, StepTick, useRefreshChecklists } from '@/shared/work/staff-checklists';

type Checklist = Schemas['StaffChecklistDto'];
type Act = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;

/** Starts one for a person, or for whoever is chosen. */
export function StartChecklist({ person, onStarted }: { person?: Schemas['EmployeeDto']; onStarted: (c: Checklist) => void }) {
  const refresh = useRefreshChecklists();
  return (
    <FormDialog
      trigger={person ? 'Start checklist' : <><Plus aria-hidden /> Start checklist</>}
      variant={person ? 'secondary' : 'primary'}
      title={person ? `Checklist for ${fullName(person)}` : 'Start a checklist'}
      description="Everyone who has a step is told at once, the person included. You get the steps of HR. No account is changed by this."
      submit="Start"
      onSubmit={async (v) => {
        const made = await api<Checklist>('/staff-checklists', { method: 'POST', body: { userId: v.userId ?? person?.id, kind: v.kind, day: v.day } });
        await refresh();
        toast('Checklist started');
        onStarted(made);
      }}
    >
      {person ? null : <PersonPicker name="userId" label="Who?" required />}
      <Field label="What for?">
        <Select name="kind" defaultValue={person && person.status !== 'INVITED' ? 'LEAVING' : 'JOINING'}>
          <option value="JOINING">They join</option>
          <option value="LEAVING">They leave</option>
        </Select>
      </Field>
      <Field label="First or last day">
        <Input type="date" name="day" required defaultValue={person?.status === 'INVITED' ? (person.details?.startDate?.slice(0, 10) ?? companyToday()) : undefined} />
      </Field>
    </FormDialog>
  );
}

export function StaffChecklist({ id }: { id: string }) {
  const refresh = useRefreshChecklists();
  const query = useQuery({ queryKey: ['staff-checklists', id], queryFn: () => api<Checklist>(`/staff-checklists/${id}`) });
  const act: Act = async (path, method, body, done) => {
    await api(`/staff-checklists/${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <>
      <Link href="/checklists" className="mb-4 inline-block text-sm font-medium text-primary underline">
        All checklists
      </Link>
      <QueryView query={query}>
        {(c) => {
          const open = c.total - c.done;
          return (
            <>
              <PageHeader
                title={`${KINDS[c.kind].name}: ${c.person ? fullName(c.person) : 'Someone'}`}
                description={
                  <span className="flex flex-wrap items-center gap-3">
                    {KINDS[c.kind].day} {formatDate(c.day)}
                    {c.closedAt ? <Badge>Finished {formatDate(c.closedAt)}</Badge> : <Badge tone={c.overdue ? 'warn' : 'neutral'}>{c.done} of {c.total} done</Badge>}
                  </span>
                }
                actions={
                  c.closedAt ? (
                    <Button size="sm" variant="secondary" onClick={() => void act(id, 'PATCH', { closed: false }, 'Opened again').catch((e: Error) => toast(e.message))}>
                      Open again
                    </Button>
                  ) : (
                    <>
                      <FormDialog
                        trigger="Change the day"
                        title={`${KINDS[c.kind].day} of ${c.person ? fullName(c.person) : 'this person'}`}
                        description="Steps that are not done move along with it."
                        submit="Save"
                        onSubmit={({ day }) => act(id, 'PATCH', { day }, 'Day changed')}
                      >
                        <Field label={KINDS[c.kind].day}>
                          <Input type="date" name="day" required defaultValue={c.day.slice(0, 10)} />
                        </Field>
                      </FormDialog>
                      <ConfirmButton
                        trigger="Finish"
                        tone="primary"
                        title="Finish this checklist?"
                        description={open ? `${plural(open, 'step is', 'steps are')} not done. ${open === 1 ? 'It disappears' : 'They disappear'} from people’s lists.` : 'Every step is done.'}
                        confirm="Finish"
                        onConfirm={() => act(id, 'PATCH', { closed: true }, 'Checklist finished')}
                      />
                    </>
                  )
                }
              />
              <div className="grid grid-cols-1 gap-5">
                <Panel title="Steps" note={c.owner ? `Looked after by ${fullName(c.owner)}` : undefined} actions={c.closedAt ? null : <AddStep id={id} act={act} />}>
                  {c.steps.length ? (
                    <ul aria-label="Steps" className="divide-y divide-line">
                      {c.steps.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-3">
                          {c.closedAt ? null : <StepTick step={s} />}
                          <div className="min-w-0 flex-1 basis-48 pt-1">
                            <p className="font-medium">{s.title}</p>
                            <p className="text-sm text-muted">
                              {s.assignee ? fullName(s.assignee) : 'Nobody'}
                              {s.doneBy && s.doneBy.id !== s.assignee?.id ? `, ticked by ${fullName(s.doneBy)}` : ''}
                            </p>
                            {s.detail ? <p className="mt-1 text-sm">{s.detail}</p> : null}
                            {s.note ? <p className="mt-1 text-sm whitespace-pre-line text-muted">Note: {s.note}</p> : null}
                          </div>
                          <span className="flex flex-wrap items-center gap-1 pt-1">
                            <DueBadge step={s} />
                            {c.closedAt ? null : (
                              <>
                                <StepNote step={s} />
                                <FormDialog
                                  trigger="Change"
                                  variant="ghost"
                                  label={`Change ${s.title}`}
                                  title={s.title}
                                  submit="Save"
                                  onSubmit={({ assigneeId, dueDate }) => act(`steps/${s.id}`, 'PATCH', { assigneeId, dueDate }, 'Step changed')}
                                >
                                  <PersonPicker name="assigneeId" label="Who does it?" required defaultValue={s.assignee} />
                                  <Field label="By">
                                    <Input type="date" name="dueDate" required defaultValue={s.dueDate.slice(0, 10)} />
                                  </Field>
                                </FormDialog>
                                <ConfirmButton
                                  trigger="Remove"
                                  variant="ghost"
                                  label={`Remove ${s.title}`}
                                  title="Remove this step?"
                                  description="Only from this checklist. The steps new ones start with stay."
                                  confirm="Remove step"
                                  onConfirm={() => act(`steps/${s.id}`, 'DELETE', undefined, 'Step removed')}
                                />
                              </>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="There are no steps." />
                  )}
                </Panel>
                {c.kind === 'LEAVING' && !c.closedAt ? <Handover id={id} /> : null}
              </div>
            </>
          );
        }}
      </QueryView>
    </>
  );
}

function AddStep({ id, act }: { id: string; act: Act }) {
  return (
    <FormDialog trigger="Add a step" title="Add a step" submit="Add step" onSubmit={(v) => act(`${id}/steps`, 'POST', given(v), 'Step added')}>
      <Field label="What has to happen?">
        <Input name="title" required minLength={2} maxLength={120} />
      </Field>
      <Field label="Details" hint="Optional">
        <Textarea name="detail" rows={2} maxLength={500} />
      </Field>
      <PersonPicker name="assigneeId" label="Who does it?" required />
      <Field label="By">
        <Input type="date" name="dueDate" required defaultValue={companyToday()} />
      </Field>
    </FormDialog>
  );
}
