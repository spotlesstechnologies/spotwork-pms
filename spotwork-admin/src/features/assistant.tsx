'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { QueryView } from '@/shared/ui/data';
import { Field, Input } from '@/shared/ui/form';
import { ConfirmButton } from '@/shared/ui/dialog';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Facts, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type Settings = Schemas['AiSettingsDto'];
const STATES = { READY: ['On', 'good'], OFF: ['Off', 'neutral'], NO_KEY: ['Configuration required', 'warn'] } as const;
const count = (n: number) => n.toLocaleString('en-GB');

export function AssistantSettings() {
  const queries = useQueryClient();
  const settings = useQuery({ queryKey: ['ai', 'settings'], queryFn: () => api<Settings>('/ai/settings') });
  const save = async (body: Schemas['UpdateAiSettingsDto'], said: string) => {
    queries.setQueryData(['ai', 'settings'], await api<Settings>('/ai/settings', { method: 'PATCH', body }));
    toast(said);
  };
  return (
    <>
      <PageHeader title="SpotWork AI" description="Decide whether staff can use it, and how much. Nobody can read the conversations of someone else, here or anywhere." />
      <QueryView query={settings}>
        {(s) => (
          <div className="grid gap-6">
            {s.state === 'NO_KEY' ? (
              <Notice tone="warn">There is no key for Anthropic yet. Set ANTHROPIC_API_KEY on the server and restart the API. The key is never shown here.</Notice>
            ) : null}
            <Panel title="Use" actions={<Badge tone={STATES[s.state][1]}>{STATES[s.state][0]}</Badge>}>
              <Facts
                items={[
                  ['Model', s.model],
                  ['Most questions for one person in a day', count(s.dailyQuestions)],
                ]}
              />
              <div className="flex flex-wrap gap-2 px-5 pb-5">
                {s.enabled ? (
                  <ConfirmButton trigger="Turn off" title="Turn off SpotWork AI?" description="Nobody can ask it anything until it is turned on again. Conversations stay, and are deleted after 90 days as usual." confirm="Turn off" onConfirm={() => save({ enabled: false }, 'SpotWork AI is off')} />
                ) : s.state === 'OFF' ? (
                  <ConfirmButton
                    trigger="Turn on"
                    tone="primary"
                    title="Turn on SpotWork AI for all staff?"
                    description="What people ask, and the records it looks up for them, is then sent to Anthropic to be answered. It never sees more than the person asking, and nothing about leave, attendance, reviews, feedback, requests or answers to forms."
                    confirm="Turn on"
                    onConfirm={() => save({ enabled: true }, 'SpotWork AI is on')}
                  />
                ) : null}
                <FormDialog trigger="Change the limit" title="Questions in a day" submit="Save" onSubmit={(v) => save({ dailyQuestions: Number(v.dailyQuestions) }, 'Limit saved')}>
                  <Field label="Most questions for one person in a day" hint="Each question costs money. The price depends on how much it has to look up.">
                    <Input name="dailyQuestions" type="number" min={1} max={1000} required defaultValue={s.dailyQuestions} />
                  </Field>
                </FormDialog>
              </div>
            </Panel>
            <Panel title="The last 30 days" note="Everyone together">
              <Facts
                items={[
                  ['Questions', count(s.questions)],
                  ['People who asked', count(s.people)],
                  ['Tokens read', count(s.inputTokens)],
                  ['Tokens written', count(s.outputTokens)],
                ]}
              />
              <p className="px-5 pb-5 text-sm text-muted">Anthropic bills by tokens, which are pieces of words. The exact cost is in your account there.</p>
            </Panel>
          </div>
        )}
      </QueryView>
    </>
  );
}
