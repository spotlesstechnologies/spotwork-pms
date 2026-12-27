'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, GitBranch, Hourglass, ListChecks, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { type DragEvent, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { label, plural } from '@/shared/lib/format';
import { QueryView } from '@/shared/ui/data';
import { FormError } from '@/shared/ui/form';
import { Badge } from '@/shared/ui/primitives';
import { ANY, Assignees, CATEGORY_TONE, DueDate, Labels, PlanFilter, type PlanChoice, Priority } from '@/shared/work/task-list';
import { place } from './board-order';

type Card = Schemas['TaskCardDto'];
type Status = Schemas['WorkflowStatusDto'];
interface Move {
  card: Card;
  to: Status;
  beforeId: string | null;
}

const menuItem = 'flex h-9 cursor-pointer items-center rounded px-3 outline-none data-highlighted:bg-sunken';

export function Board({ project, sprintId = '' }: { project: Schemas['ProjectDto']; sprintId?: string }) {
  const queries = useQueryClient();
  const key = ['board', project.id];
  const board = useQuery({
    queryKey: key,
    queryFn: () => api<Card[]>(`/projects/${project.id}/board`),
    // Picks up colleagues' moves until live updates arrive in Phase 3.
    refetchInterval: 15_000,
  });
  const [choice, setChoice] = useState<PlanChoice>({ ...ANY, sprintId });
  const shown = (c: Card) =>
    (!choice.sprintId || c.sprint?.id === choice.sprintId) &&
    (!choice.epicId || c.epic?.id === choice.epicId) &&
    (!choice.releaseId || c.release?.id === choice.releaseId) &&
    (!choice.milestoneId || c.milestone?.id === choice.milestoneId) &&
    (!choice.labelId || c.labels.some((l) => l.id === choice.labelId));
  const [dragged, setDragged] = useState<Card | null>(null);
  const [over, setOver] = useState<{ statusId: string; beforeId: string | null } | null>(null);

  const move = useMutation({
    mutationFn: ({ card, to, beforeId }: Move) =>
      api(`/tasks/${card.id}/move`, { method: 'POST', body: { statusId: to.id, beforeId } }),
    onMutate: async ({ card, to, beforeId }) => {
      await queries.cancelQueries({ queryKey: key });
      queries.setQueryData<Card[]>(key, (cards) => cards && place(cards, card.id, { status: to }, beforeId));
    },
    // After a refusal this also puts the card back where the API says it is.
    onSettled: () => {
      for (const queryKey of [key, ['backlog'], ['sprint'], ['calendar'], ['timeline'], ['tasks'], ['task'], ['project', project.id], ['projects']]) void queries.invalidateQueries({ queryKey });
    },
  });

  const allowed = (card: Card | null, to: Status) =>
    card !== null &&
    (card.status.id === to.id || Boolean(project.statuses.find((s) => s.id === card.status.id)?.nextIds.includes(to.id)));
  const end = () => {
    setDragged(null);
    setOver(null);
  };
  const hover = (event: DragEvent, to: Status, beforeId: string | null) => {
    if (!allowed(dragged, to)) return;
    event.preventDefault();
    event.stopPropagation();
    if (over?.statusId !== to.id || over.beforeId !== beforeId) setOver({ statusId: to.id, beforeId });
  };
  const drop = (event: DragEvent, to: Status) => {
    event.preventDefault();
    if (dragged && over && over.beforeId !== dragged.id) move.mutate({ card: dragged, to, beforeId: over.beforeId });
    end();
  };

  return (
    <QueryView query={board} rows={6}>
      {(cards) => (
        <div className="grid gap-4">
          <FormError error={move.error} />
          <div className="flex max-w-4xl flex-wrap gap-4 *:min-w-32 *:flex-1 empty:hidden">
            <PlanFilter plan={project} value={choice} onChange={setChoice} />
          </div>
          <div role="region" aria-label="Board" tabIndex={0} className="relative flex items-start gap-3 overflow-x-auto pb-4">
            {project.statuses.map((s) => {
              const column = cards.filter((c) => c.status.id === s.id && shown(c));
              const target = over?.statusId === s.id;
              return (
                <section
                  key={s.id}
                  aria-labelledby={`status-${s.id}`}
                  onDragOver={(e) => hover(e, s, null)}
                  onDrop={(e) => drop(e, s)}
                  className={cn(
                    'w-68 shrink-0 rounded-lg border bg-sunken p-2',
                    target ? 'border-primary' : 'border-line',
                    dragged && !allowed(dragged, s) && 'opacity-50',
                  )}
                >
                  <h2 className="flex items-center justify-between px-2 py-1.5 text-sm font-semibold">
                    <span id={`status-${s.id}`}>
                      <Badge tone={CATEGORY_TONE[s.category]}>{s.name}</Badge>
                    </span>
                    <span className="font-medium text-muted tabular-nums">
                      {column.length}
                      <span className="sr-only"> tasks</span>
                    </span>
                  </h2>
                  <ul className="grid min-h-16 content-start gap-2 pt-1">
                    {column.map((card, i) => (
                      <li
                        key={card.id}
                        draggable={project.canContribute}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', card.ref);
                          setDragged(card);
                        }}
                        onDragEnd={end}
                        onDragOver={(e) => hover(e, s, card.id)}
                        className={cn(
                          'relative rounded-md border border-line bg-surface p-3 shadow-card',
                          project.canContribute && 'cursor-grab',
                          dragged?.id === card.id && 'opacity-50',
                          target && over.beforeId === card.id && dragged?.id !== card.id && 'border-t-2 border-t-primary',
                        )}
                      >
                        <CardFace card={card}>
                          {project.canContribute ? (
                            <MoveMenu
                              card={card}
                              targets={project.statuses.filter((to) => to.id !== s.id && allowed(card, to))}
                              onTarget={(to) => move.mutate({ card, to, beforeId: null })}
                              onUp={i > 0 ? () => move.mutate({ card, to: s, beforeId: column[i - 1]!.id }) : undefined}
                              onDown={i < column.length - 1 ? () => move.mutate({ card, to: s, beforeId: column[i + 2]?.id ?? null }) : undefined}
                            />
                          ) : null}
                        </CardFace>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="text-sm text-muted">Tasks finished or cancelled more than 30 days ago are in the list view.</p>
        </div>
      )}
    </QueryView>
  );
}

function CardFace({ card, children }: { card: Card; children: React.ReactNode }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm text-muted">
          {card.ref}
          {card.type === 'TASK' ? '' : `, ${label(card.type).toLowerCase()}`}
        </span>
        {children}
      </div>
      <Link href={`/tasks/${card.ref}`} draggable={false} className="mt-0.5 block font-medium break-words hover:underline">
        {card.title}
      </Link>
      {card.labels.length ? (
        <div className="mt-2">
          <Labels labels={card.labels} />
        </div>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
        <Priority value={card.priority} compact />
        <DueDate task={card} />
        {card.points === null ? null : <span>{plural(card.points, 'point')}</span>}
        {card.subtaskCount ? (
          <span className="inline-flex items-center gap-1">
            <GitBranch aria-hidden className="size-3.5" /> {card.subtasksDone}/{card.subtaskCount}
            <span className="sr-only"> subtasks done</span>
          </span>
        ) : null}
        {card.checklistCount ? (
          <span className="inline-flex items-center gap-1">
            <ListChecks aria-hidden className="size-3.5" /> {card.checklistDone}/{card.checklistCount}
            <span className="sr-only"> checklist items done</span>
          </span>
        ) : null}
        {card.commentCount ? (
          <span className="inline-flex items-center gap-1">
            <MessageSquare aria-hidden className="size-3.5" /> {card.commentCount}
            <span className="sr-only"> comments</span>
          </span>
        ) : null}
        {card.waiting ? (
          <span className="inline-flex items-center gap-1 text-warn">
            <Hourglass aria-hidden className="size-3.5" /> Waiting
          </span>
        ) : null}
        {card.assignees.length ? (
          <span className="ml-auto">
            <Assignees people={card.assignees} />
          </span>
        ) : null}
      </div>
    </>
  );
}

/** Everything dragging does, for keyboards, touch screens and assistive technology. */
export function MoveMenu<T extends { id: string; name: string }>({ card, targets, onTarget, onUp, onDown }: {
  card: Card;
  targets: T[];
  onTarget: (to: T) => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`Move ${card.ref}`} className="-mt-1 -mr-1 rounded p-1.5 text-muted hover:bg-sunken hover:text-ink">
        <Ellipsis aria-hidden className="size-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" className="z-50 w-52 rounded-lg border border-line bg-raised p-1.5 shadow-xl">
          {onUp ? <Menu.Item className={menuItem} onSelect={onUp}>Move up</Menu.Item> : null}
          {onDown ? <Menu.Item className={menuItem} onSelect={onDown}>Move down</Menu.Item> : null}
          {(onUp || onDown) && targets.length ? <Menu.Separator className="my-1.5 h-px bg-line" /> : null}
          {targets.map((to) => (
            <Menu.Item key={to.id} className={menuItem} onSelect={() => onTarget(to)}>
              Move to {to.name}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
