'use client';

import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { ticks } from '../lib/ticks';

const EDGE = { top: 24, right: 12, bottom: 28, left: 44 };

export interface FigurePoint {
  key: string;
  /** Below the chart, such as "3 Aug". */
  short: string;
  /** In full, such as "Week of 3 August 2026". */
  name: string;
  value: number | null;
}

/**
 * One figure over time. One series, so one colour and no legend. A gap means
 * that nothing is known, which is not the same as none.
 */
export function FigureChart({ title, points, write, target, targetName = 'Target', height = 190 }: {
  title: string;
  points: FigurePoint[];
  /** The value with its unit. */
  write: (value: number) => string;
  target?: number;
  targetName?: string;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);

  const known = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const scale = ticks(Math.max(1, ...known, target ?? 0));
  const slot = Math.max(1, (width - EDGE.left - EDGE.right) / Math.max(1, points.length));
  const middle = (i: number) => EDGE.left + (i + 0.5) * slot;
  const base = height - EDGE.bottom;
  const y = (n: number) => base - (Math.max(0, n) / scale.at(-1)!) * (base - EDGE.top);
  const every = Math.max(1, Math.ceil(58 / slot));
  const bar = Math.min(28, Math.max(2, slot - 6));
  const end = points.length - 1;
  const latest = points.findLastIndex((p) => p.value !== null);
  const says = latest < 0 ? 'Nothing is known yet.' : `${points[latest]!.name}: ${write(points[latest]!.value!)}.`;
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left - EDGE.left;
    setHovered(Math.min(end, Math.max(0, Math.floor(at / slot))));
  };
  return (
    <div ref={box} className="relative" style={{ height }}>
      {width ? (
        <svg
          role="img"
          aria-label={`${title}. ${says}${target === undefined ? '' : ` ${targetName}: ${write(target)}.`}`}
          width={width}
          height={height}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => setHovered(null)}
          className="absolute top-0 left-0 max-w-full touch-pan-y text-sm"
        >
          {scale.map((n) => (
            <g key={n}>
              <line x1={EDGE.left} x2={width - EDGE.right} y1={y(n)} y2={y(n)} className="stroke-line" />
              <text x={EDGE.left - 8} y={y(n)} dy="0.35em" textAnchor="end" className="fill-muted tabular-nums">
                {n.toLocaleString('en-GB')}
              </text>
            </g>
          ))}
          {hovered === null ? null : <rect x={middle(hovered) - slot / 2} y={EDGE.top} width={slot} height={base - EDGE.top} className="fill-sunken" />}
          {points.map((p, i) => (
            <g key={p.key}>
              {(end - i) % every ? null : (
                <text x={middle(i)} y={height - 6} textAnchor="middle" className="fill-muted">
                  {p.short}
                </text>
              )}
              {p.value ? <path d={column(middle(i) - bar / 2, y(p.value), bar, base)} className="fill-series-1" /> : null}
              {i === latest ? (
                <text x={middle(i)} y={y(p.value!) - 7} textAnchor={i === end && slot < 40 ? 'end' : 'middle'} dx={i === end && slot < 40 ? bar / 2 : 0} className="fill-ink font-semibold">
                  {write(p.value!)}
                </text>
              ) : null}
            </g>
          ))}
          {target === undefined ? null : <line x1={EDGE.left} x2={width - EDGE.right} y1={y(target)} y2={y(target)} strokeWidth={1.5} strokeDasharray="6 4" className="stroke-ink" />}
        </svg>
      ) : null}
      {hovered === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-raised px-3 py-2 text-sm whitespace-nowrap shadow-lg"
          style={hovered > end / 2 ? { right: width - middle(hovered) + slot / 2 + 6 } : { left: middle(hovered) + slot / 2 + 6 }}
        >
          <p className="text-muted">{points[hovered]!.name}</p>
          <p className="font-semibold">{points[hovered]!.value === null ? 'Not known' : write(points[hovered]!.value)}</p>
        </div>
      )}
    </div>
  );
}

/** A bar from the baseline with a rounded top. */
function column(x: number, top: number, width: number, base: number): string {
  const r = Math.min(4, width / 2, base - top);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${base}Z`;
}
