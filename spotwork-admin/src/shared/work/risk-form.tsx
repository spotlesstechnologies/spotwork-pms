import type { Schemas } from '../lib/api';
import { fullName, label } from '../lib/format';
import { Field, Input, Select, Textarea } from '../ui/form';
import type { FormValues } from '../ui/form-dialog';
import { RATINGS } from './risk-list';

type Project = Schemas['ProjectDto'];
type Risk = Schemas['RiskDto'];

export const riskBody = (v: FormValues) => ({ ...v, ownerId: v.ownerId || null, reviewDate: v.reviewDate || null });

export function RiskFields({ project, risk: r }: { project: Project; risk?: Risk }) {
  return (
    <>
      <Field label="What might happen?">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={r?.title} />
      </Field>
      <Field label="What would it do?">
        <Textarea name="effect" maxLength={2000} defaultValue={r?.effect} />
      </Field>
      <Field label="What are we doing about it?">
        <Textarea name="response" maxLength={2000} defaultValue={r?.response} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {([['likelihood', 'Likelihood'], ['impact', 'Impact']] as const).map(([name, text]) => (
          <Field key={name} label={text}>
            <Select name={name} defaultValue={r?.[name] ?? 'MEDIUM'}>
              {RATINGS.map((v) => (
                <option key={v} value={v}>
                  {label(v)}
                </option>
              ))}
            </Select>
          </Field>
        ))}
        <Field label="Watched by">
          <Select name="ownerId" defaultValue={r?.owner?.id ?? ''}>
            <option value="">Nobody yet</option>
            {project.members
              .filter((m) => m.role !== 'VIEWER' || m.id === r?.owner?.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {fullName(m)}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Look at it again on">
          <Input type="date" name="reviewDate" defaultValue={r?.reviewDate?.slice(0, 10)} />
        </Field>
        {r ? (
          <Field label="Where it stands">
            <Select name="state" defaultValue={r.state}>
              <option value="OPEN">Open: it could still happen</option>
              <option value="HAPPENED">It happened</option>
              <option value="CLOSED">Closed: it can no longer happen</option>
            </Select>
          </Field>
        ) : null}
      </div>
    </>
  );
}
