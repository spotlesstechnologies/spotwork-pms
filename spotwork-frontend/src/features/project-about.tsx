'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useMakesChannels } from '@/shared/chat/start';
import { ConfirmButton } from '@/shared/ui/dialog';
import { buttonStyles, Facts, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { EditProject } from '@/shared/work/edit-project';
import { ProjectMembers } from '@/shared/work/project-members';
import { Progress } from '@/shared/work/project-list';
import { LabelsPanel } from './labels';
import { RecurringPanel } from './recurring';
import { RepositoriesPanel } from './repositories';
import { useRefreshWork } from '@/shared/work/task-form';
import { SaveTemplate } from '@/shared/work/templates';
import { WorkflowPanel } from './workflow';

type Project = Schemas['ProjectDto'];

export function ProjectAbout({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <div className="grid gap-6">
      <Panel
        title="About"
        actions={
          p.canManage || p.channelId ? (
            <div className="flex flex-wrap gap-2">
              <ProjectChat project={p} />
              {!p.canManage ? null : <>
              {p.archived ? null : <><EditProject project={p} /><SaveTemplate project={p} /></>}
              <ConfirmButton
                trigger={p.archived ? 'Restore' : 'Archive'}
                title={p.archived ? `Restore ${p.name}?` : `Archive ${p.name}?`}
                description={
                  p.archived
                    ? 'Its members will be able to work on it again.'
                    : 'It leaves every list and figure, and nobody can change its tasks. You can restore it later.'
                }
                confirm={p.archived ? 'Restore project' : 'Archive project'}
                onConfirm={() => save('', 'PATCH', { archived: !p.archived }, p.archived ? 'Project restored' : 'Project archived')}
              />
              </>}
            </div>
          ) : null
        }
      >
        {p.description ? <p className="max-w-prose px-5 pt-5 break-words whitespace-pre-wrap">{p.description}</p> : null}
        <Facts
          items={[
            ['Owner', p.owner ? fullName(p.owner) : null],
            ['Belongs to', [p.organisation.name, p.departmentName].filter(Boolean).join(', ')],
            ['Starts', p.startDate ? formatDate(p.startDate) : null],
            ['Due', p.dueDate ? formatDate(p.dueDate) : null],
            ['Progress', <Progress key="p" project={p} />],
          ]}
        />
      </Panel>
      <ProjectMembers project={p} />
      <WorkflowPanel project={p} />
      <LabelsPanel project={p} />
      <RecurringPanel project={p} />
      <RepositoriesPanel project={p} />
    </div>
  );
}

/** One channel for the people of the project, who join and leave it with the project. */
export function ProjectChat({ project: p }: { project: Project }) {
  const router = useRouter();
  const refresh = useRefreshWork();
  const makesChannels = useMakesChannels();
  if (p.channelId) return <Link href={`/chat/${p.channelId}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open chat</Link>;
  if (!p.canManage || p.archived || !makesChannels) return null;
  return (
    <ConfirmButton
      trigger="Start a channel"
      title={`Start a channel for ${p.name}?`}
      description="Everyone in the project joins it, and leaves it when they leave the project. Nobody else can read it."
      confirm="Start channel"
      tone="primary"
      onConfirm={async () => {
        const channel = await api<Schemas['ChannelDto']>('/chat/channels', { method: 'POST', body: { name: p.name.slice(0, 80), isPrivate: true, projectId: p.id } });
        await refresh();
        router.push(`/chat/${channel.id}`);
      }}
    />
  );
}
