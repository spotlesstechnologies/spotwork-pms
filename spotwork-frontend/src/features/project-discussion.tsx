'use client';

import type { Schemas } from '@/shared/lib/api';
import { EmptyState } from '@/shared/ui/data';
import { Panel } from '@/shared/ui/primitives';
import { ConversationScreen } from '@/shared/chat/conversation';
import { ProjectChat } from './project-about';

/** The project's own channel, read and written here as in Chat. Only its people are in it. */
export function ProjectDiscussion({ project: p }: { project: Schemas['ProjectDto'] }) {
  if (p.channelId) {
    return (
      <div className="flex h-[max(24rem,calc(100dvh-19rem))] overflow-hidden rounded-lg border border-line bg-surface shadow-card">
        <ConversationScreen id={p.channelId} />
      </div>
    );
  }
  return (
    <Panel title="Discussion" actions={<ProjectChat project={p} />}>
      <EmptyState title="This project has no channel you can read.">
        {p.canManage ? 'Start one, and everyone in the project can talk here and in Chat.' : 'A manager of the project can start one for its people.'}
      </EmptyState>
    </Panel>
  );
}
