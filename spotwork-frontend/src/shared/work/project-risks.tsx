'use client';

import { Plus } from 'lucide-react';
import { api, type Schemas } from '../lib/api';
import { ConfirmButton } from '../ui/dialog';
import { FormDialog } from '../ui/form-dialog';
import { toast } from '../ui/toast';
import { RiskList } from './risk-list';
import { riskBody, RiskFields } from './risk-form';
import { useRefreshWork } from './task-form';

type Project = Schemas['ProjectDto'];

export function Risks({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', data: object | undefined, done: string) => {
    await api(`/projects/${p.id}/risks${path}`, { method, body: data });
    await refresh();
    toast(done);
  };
  return (
    <RiskList
      scope={{ projectId: p.id }}
      hideProject
      empty="No open risks. Note anything that could stop this project from finishing well."
      add={
        p.canContribute ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add risk</>}
            title="Add a risk"
            description="Something that may happen, and would harm the project if it did."
            submit="Add risk"
            onSubmit={(v) => save('', 'POST', riskBody(v), 'Risk added')}
          >
            <RiskFields project={p} />
          </FormDialog>
        ) : null
      }
      actions={(r) =>
        p.canContribute ? (
          <div className="flex flex-wrap gap-2">
            <FormDialog
              trigger="Edit"
              label={`Edit ${r.title}`}
              title="Edit risk"
              submit="Save changes"
              onSubmit={(v) => save(`/${r.id}`, 'PATCH', riskBody(v), 'Risk saved')}
            >
              <RiskFields project={p} risk={r} />
            </FormDialog>
            {p.canManage ? (
              <ConfirmButton
                variant="ghost"
                trigger="Delete"
                label={`Delete ${r.title}`}
                title="Delete this risk?"
                description="Close it instead if you may want to look back at it."
                confirm="Delete risk"
                onConfirm={() => save(`/${r.id}`, 'DELETE', undefined, 'Risk deleted')}
              />
            ) : null}
          </div>
        ) : null
      }
    />
  );
}
