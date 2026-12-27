'use client';

import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Schemas } from '@/shared/lib/api';
import { formatDate, formatDay, shiftDay } from '@/shared/lib/format';
import { ticks } from '@/shared/lib/ticks';
import { Table } from '@/shared/ui/data';
import { evenPace } from './sprint-math';

const HEIGHT = 240;
const EDGE = { top: 24, right: 16, bottom: 28, left: 36 };
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const tidy = (n: number) => Math.round(n * 10) / 10;

/** Work left after each day of a sprint, against an even pace to its last day. */
export function Burndown({ sprint }: { sprint: Schemas['SprintReportDto'] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);

  // A team that does not size its work can still count it.
  const sized = sprint.totalPoints > 0 || Boolean(sprint.committedPoints);
  const unit = sized ? 'points' : 'tasks';
  const total = (sized ? sprint.committedPoints : sprint.committedTasks) ?? 0;
  const left = [total, ...sprint.days.map((d) => (sized ? d.totalPoints - d.donePoints : d.totalTasks - d.doneTasks))];
  const start = sprint.startDate.slice(0, 10);
  const pace = evenPace(total, start, sprint.endDate.slice(0, 10));

  const steps = Math.max(pace.length, left.length) - 1;
  const last = left.length - 1;
  const scale = ticks(Math.max(...left));
  const across = width - EDGE.left - EDGE.right;
  const x = (i: number) => EDGE.left + (i / steps) * across;
  const y = (n: number) => HEIGHT - EDGE.bottom - (n / scale.at(-1)!) * (HEIGHT - EDGE.top - EDGE.bottom);
  const path = (values: number[]) => values.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join('');
  /** The start has no day of its own; step 1 is the end of the first day. */
  const dayOf = (step: number) => shiftDay(start, step - 1);
  const every = Math.max(1, Math.ceil((steps * 64) / Math.max(1, across)));
  const named = Array.from({ length: steps }, (_, i) => i + 1).filter((i) => (steps - i) % every === 0);
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setHovered(Math.min(steps, Math.max(0, Math.round(((at - EDGE.left) / across) * steps))));
  };

  return (
    <figure className="grid grid-cols-1 gap-3">
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span className="font-medium text-ink">{sized ? 'Points left' : 'Tasks left'} each day</span>
        <span className="inline-flex items-center gap-2">
          <Key /> Left
        </span>
        <span className="inline-flex items-center gap-2">
          <Key dashed /> Even pace
        </span>
      </figcaption>
      <div ref={box} className="relative" style={{ height: HEIGHT }}>
        {width ? (
          <svg
            role="img"
            aria-label={`${left[last]} ${unit} left, from ${total} at the start. The table below has every day.`}
            width={width}
            height={HEIGHT}
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setHovered(null)}
            className="absolute top-0 left-0 max-w-full touch-pan-y text-sm"
          >
            {scale.map((n) => (
              <g key={n}>
                <line x1={EDGE.left} x2={width - EDGE.right} y1={y(n)} y2={y(n)} className="stroke-line" />
                <text x={EDGE.left - 8} y={y(n)} dy="0.35em" textAnchor="end" className="fill-muted tabular-nums">
                  {n}
                </text>
              </g>
            ))}
            {named.map((i) => (
              <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor={i === steps ? 'end' : 'middle'} className="fill-muted">
                {shortDate.format(new Date(dayOf(i)))}
              </text>
            ))}
            {hovered === null ? null : (
              <line x1={x(hovered)} x2={x(hovered)} y1={EDGE.top} y2={HEIGHT - EDGE.bottom} className="stroke-control" />
            )}
            <path d={path(pace)} fill="none" strokeWidth={1.5} strokeDasharray="6 4" className="stroke-muted" />
            <path d={path(left)} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-primary" />
            {hovered === null || hovered >= last ? null : (
              <circle cx={x(hovered)} cy={y(left[hovered]!)} r={5} strokeWidth={2} className="fill-primary stroke-surface" />
            )}
            <circle cx={x(last)} cy={y(left[last]!)} r={5} strokeWidth={2} className="fill-primary stroke-surface" />
            <text
              // Beside the point, clear of the line that leads to it, or above it when there is no room.
              {...(x(last) + 72 < width
                ? { x: x(last) + 11, y: y(left[last]!), dy: '0.35em' }
                : { x: x(last), y: y(left[last]!) - 12, textAnchor: 'end' })}
              className="fill-ink font-semibold"
            >
              {left[last]} left
            </text>
          </svg>
        ) : null}
        {hovered === null ? null : (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-raised px-3 py-2 text-sm whitespace-nowrap shadow-lg"
            style={hovered > steps / 2 ? { right: width - x(hovered) + 10 } : { left: x(hovered) + 10 }}
          >
            <p className="text-muted">{hovered ? formatDay(dayOf(hovered)) : 'At the start'}</p>
            {hovered <= last ? (
              <p className="flex items-center gap-2">
                <Key /> <strong>{left[hovered]}</strong> left
              </p>
            ) : null}
            {pace[hovered] === undefined ? null : (
              <p className="flex items-center gap-2">
                <Key dashed /> <strong>{tidy(pace[hovered])}</strong> at an even pace
              </p>
            )}
          </div>
        )}
      </div>
      <details className="min-w-0 text-sm">
        <summary className="w-fit cursor-pointer font-medium text-primary underline">Show as a table</summary>
        <div className="mt-2 rounded-md border border-line">
          <Table caption="The sprint day by day" head={['Day', 'Points left', 'Points finished', 'Tasks left', 'Tasks finished', `Even pace, ${unit}`]}>
            {sprint.days.map((d, i) => (
              <tr key={d.date} className="tabular-nums">
                <td className="whitespace-nowrap">{formatDate(d.date)}</td>
                <td>{d.totalPoints - d.donePoints}</td>
                <td>{d.donePoints}</td>
                <td>{d.totalTasks - d.doneTasks}</td>
                <td>{d.doneTasks}</td>
                <td>{tidy(pace[i + 1] ?? 0)}</td>
              </tr>
            ))}
          </Table>
        </div>
      </details>
    </figure>
  );
}

const Key = ({ dashed }: { dashed?: boolean }) => (
  <svg aria-hidden width="18" height="4" className="shrink-0">
    <line
      x1="0"
      x2="18"
      y1="2"
      y2="2"
      strokeWidth={dashed ? 1.5 : 2}
      strokeDasharray={dashed ? '6 4' : undefined}
      className={dashed ? 'stroke-muted' : 'stroke-primary'}
    />
  </svg>
);
