'use client';

import { useQuery } from '@tanstack/react-query';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import { ticks } from '@/shared/lib/ticks';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Panel } from '@/shared/ui/primitives';

type Week = Schemas['TrendWeekDto'];
const HEIGHT = 200;
const EDGE = { top: 24, right: 12, bottom: 28, left: 40 };
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** How the work has moved over twelve weeks. Follows the organisation switcher. */
export function Trends() {
  const organisationId = useOrganisationFilter();
  const trends = useQuery({
    queryKey: ['projects', 'trends', { organisationId }],
    queryFn: () => api<Schemas['TrendsDto']>('/projects/trends', { query: { organisationId } }),
  });
  return (
    <Panel title="The last twelve weeks">
      <QueryView query={trends} rows={4}>
        {({ weeks }) => {
          if (weeks.every((w) => !w.created && !w.finished && !w.open)) return <EmptyState title="There are no tasks to show yet." />;
          const last = weeks.at(-1)!;
          return (
            <div className="grid gap-5 p-5">
              <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
                <Chart
                  title="Tasks created and finished each week"
                  says={`This week so far, ${last.created} created and ${last.finished} finished.`}
                  weeks={weeks}
                  max={Math.max(...weeks.flatMap((w) => [w.created, w.finished]))}
                  series={[{ name: 'Created', key: 'created', fill: 'fill-series-1', swatch: 'bg-series-1' }, { name: 'Finished', key: 'finished', fill: 'fill-series-2', swatch: 'bg-series-2' }]}
                />
                <Chart
                  title="Tasks open at the end of each week"
                  says={`${last.open} open now, from ${weeks[0]!.open} twelve weeks ago.`}
                  weeks={weeks}
                  max={Math.max(...weeks.map((w) => w.open))}
                  series={[{ name: 'Open', key: 'open', fill: 'fill-series-1', swatch: 'bg-series-1' }]}
                  line
                />
              </div>
              <p className="text-sm text-muted">
                The last week is not over yet. Work counts by what was created and finished in projects that are not archived. It does not measure any one person.
              </p>
              <details className="min-w-0 text-sm">
                <summary className="w-fit cursor-pointer font-medium text-primary underline">Show as a table</summary>
                <div className="mt-2 rounded-md border border-line">
                  <Table caption="Tasks by week" head={['Week', 'Created', 'Finished', 'Open at the end']}>
                    {weeks.map((w) => (
                      <tr key={w.start} className="tabular-nums">
                        <td className="whitespace-nowrap">
                          {formatDate(w.start)} to {formatDate(w.end)}
                        </td>
                        <td>{w.created}</td>
                        <td>{w.finished}</td>
                        <td>{w.open}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>
            </div>
          );
        }}
      </QueryView>
    </Panel>
  );
}

interface Series {
  name: string;
  key: 'created' | 'finished' | 'open';
  fill: string;
  swatch: string;
}

function Chart({ title, says, weeks, max, series, line }: { title: string; says: string; weeks: Week[]; max: number; series: Series[]; line?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);

  const scale = ticks(max);
  const slot = (width - EDGE.left - EDGE.right) / weeks.length;
  const middle = (i: number) => EDGE.left + (i + 0.5) * slot;
  const base = HEIGHT - EDGE.bottom;
  const y = (n: number) => base - (n / scale.at(-1)!) * (base - EDGE.top);
  const every = Math.max(1, Math.ceil(60 / slot));
  const bar = Math.min(16, (slot - 8) / series.length);
  const end = weeks.length - 1;
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left - EDGE.left;
    setHovered(Math.min(end, Math.max(0, Math.floor(at / slot))));
  };
  const Swatch = ({ look }: { look: string }): ReactNode => <span aria-hidden className={`inline-block size-2.5 rounded-sm ${look}`} />;

  return (
    <figure className="grid min-w-0 grid-cols-1 gap-3">
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span className="font-medium text-ink">{title}</span>
        {series.length > 1
          ? series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-2">
                <Swatch look={s.swatch} /> {s.name}
              </span>
            ))
          : null}
      </figcaption>
      <div ref={box} className="relative" style={{ height: HEIGHT }}>
        {width ? (
          <svg
            role="img"
            aria-label={`${title}. ${says} The table below has every week.`}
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
            {weeks.map((w, i) =>
              (end - i) % every ? null : (
                <text key={w.start} x={middle(i)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted">
                  {shortDate.format(new Date(w.start))}
                </text>
              ),
            )}
            {hovered === null ? null : line ? (
              <line x1={middle(hovered)} x2={middle(hovered)} y1={EDGE.top} y2={base} className="stroke-control" />
            ) : (
              <rect x={middle(hovered) - slot / 2} y={EDGE.top} width={slot} height={base - EDGE.top} className="fill-sunken" />
            )}
            {line ? (
              <>
                <path
                  d={weeks.map((w, i) => `${i ? 'L' : 'M'}${middle(i).toFixed(1)},${y(w.open).toFixed(1)}`).join('')}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="stroke-series-1"
                />
                {[...new Set([hovered ?? end, end])].map((i) => (
                  <circle key={i} cx={middle(i)} cy={y(weeks[i]!.open)} r={5} strokeWidth={2} className="fill-series-1 stroke-surface" />
                ))}
                <text x={middle(end)} y={y(weeks[end]!.open) - 12} textAnchor="middle" className="fill-ink font-semibold">
                  {weeks[end]!.open}
                </text>
              </>
            ) : (
              weeks.map((w, i) =>
                series.map((s, k) =>
                  w[s.key] ? (
                    <path
                      key={`${w.start}-${s.key}`}
                      d={column(middle(i) + (k - series.length / 2) * bar + 1, y(w[s.key]), bar - 2, base)}
                      className={s.fill}
                    />
                  ) : null,
                ),
              )
            )}
          </svg>
        ) : null}
        {hovered === null ? null : (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-raised px-3 py-2 text-sm whitespace-nowrap shadow-lg"
            style={hovered > end / 2 ? { right: width - middle(hovered) + slot / 2 + 6 } : { left: middle(hovered) + slot / 2 + 6 }}
          >
            <p className="text-muted">Week of {formatDate(weeks[hovered]!.start)}</p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center gap-2">
                <Swatch look={s.swatch} /> <strong>{weeks[hovered]![s.key]}</strong> {s.name.toLowerCase()}
              </p>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}

/** A bar from the baseline with a rounded top. */
function column(x: number, top: number, width: number, base: number): string {
  const r = Math.min(4, width / 2, base - top);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${base}Z`;
}
