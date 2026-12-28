'use client';

import { memo } from 'react';
import { arrowHead, centre, drawn, endsOf, FILLS, INK, type Item, type Items, letters, linesOf, PAPER, type Point, pointsOf, STROKES } from './geometry';

const FONT = "'Inter Variable', Inter, 'Segoe UI', sans-serif";
let pen: CanvasRenderingContext2D | null = null;
export function measurer(size: number, bold: boolean) {
  pen ??= document.createElement('canvas').getContext('2d');
  return (words: string) => {
    if (!pen) return words.length * size * 0.55;
    pen.font = `${bold ? 600 : 400} ${size}px ${FONT}`;
    return pen.measureText(words).width;
  };
}
const bold = (i: Item) => i.kind === 'FRAME' || i.kind === 'TEXT';

/** Everything on the board. Only attributes, no style sheets, so that it can be saved as a picture as it is. */
export const Shapes = memo(function Shapes({ items, hidden }: { items: Items; hidden: string | null }) {
  return drawn(items).map(([id, i]) => {
    if (i.kind !== 'LINE') return <Shape key={id} item={i} wordless={id === hidden} />;
    const [a, b] = endsOf(i, items);
    return <Line key={id} colour={i.colour} arrow={i.arrow ?? false} text={id === hidden ? '' : i.text} ax={a.x} ay={a.y} bx={b.x} by={b.y} />;
  });
});

const Line = memo(function Line({ colour, arrow, text, ax, ay, bx, by }: { colour: Item['colour']; arrow: boolean; text: string; ax: number; ay: number; bx: number; by: number }) {
  const stroke = STROKES[colour];
  const [a, b]: [Point, Point] = [{ x: ax, y: ay }, { x: bx, y: by }];
  const label = text.trim().split('\n')[0] ?? '';
  const wide = label ? measurer(13, false)(label) + 12 : 0;
  return (
    <g>
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke={stroke} strokeWidth={2} strokeLinecap="round" />
      {arrow ? <polygon points={arrowHead(a, b)} fill={stroke} /> : null}
      {label ? (
        <>
          <rect x={(ax + bx) / 2 - wide / 2} y={(ay + by) / 2 - 11} width={wide} height={22} rx={4} fill={PAPER} />
          <text x={(ax + bx) / 2} y={(ay + by) / 2 + 4.5} textAnchor="middle" fontFamily={FONT} fontSize={13} fill={INK}>
            {label}
          </text>
        </>
      ) : null}
    </g>
  );
});

const Shape = memo(function Shape({ item: i, wordless }: { item: Item; wordless: boolean }) {
  const fill = FILLS[i.colour];
  const stroke = STROKES[i.colour];
  const c = centre(i);
  return (
    <g>
      {i.kind === 'NOTE' ? <rect x={i.x} y={i.y} width={i.w} height={i.h} rx={3} fill={fill} stroke="#00000022" /> : null}
      {i.kind === 'BOX' ? <rect x={i.x} y={i.y} width={i.w} height={i.h} rx={8} fill={fill} stroke={stroke} strokeWidth={1.5} /> : null}
      {i.kind === 'OVAL' ? <ellipse cx={c.x} cy={c.y} rx={i.w / 2} ry={i.h / 2} fill={fill} stroke={stroke} strokeWidth={1.5} /> : null}
      {i.kind === 'DIAMOND' ? <polygon points={`${c.x},${i.y} ${i.x + i.w},${c.y} ${c.x},${i.y + i.h} ${i.x},${c.y}`} fill={fill} stroke={stroke} strokeWidth={1.5} /> : null}
      {i.kind === 'FRAME' ? <rect x={i.x} y={i.y} width={i.w} height={i.h} rx={10} fill={fill} fillOpacity={0.35} stroke={stroke} strokeOpacity={0.6} strokeWidth={1.5} /> : null}
      {i.kind === 'DRAWING' ? <polyline points={pointsOf(i).map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {wordless || i.kind === 'DRAWING' ? null : <Words item={i} />}
    </g>
  );
});

const PADDING = 12;
/** How the words of something lie in it. */
export function layout(i: Item) {
  const size = letters(i);
  const step = size * 1.35;
  const middle = i.kind === 'BOX' || i.kind === 'OVAL' || i.kind === 'DIAMOND';
  // Less fits in the middle of a round or pointed shape.
  const width = Math.max(20, i.kind === 'DIAMOND' ? i.w * 0.6 : i.kind === 'OVAL' ? i.w * 0.75 : i.kind === 'TEXT' ? i.w : i.w - 2 * PADDING);
  const lines = i.text ? linesOf(i.text, width, measurer(size, bold(i))) : [];
  return { size, step, middle, width, lines, needs: lines.length * step + (i.kind === 'TEXT' ? 0 : 2 * PADDING) };
}

function Words({ item: i }: { item: Item }) {
  const { size, step, middle, lines } = layout(i);
  if (!lines.length) return null;
  const room = i.kind === 'FRAME' ? 1 : Math.max(1, Math.floor((i.h - (i.kind === 'TEXT' ? 0 : PADDING)) / step));
  const shown = lines.length > room ? [...lines.slice(0, room - 1), `${lines[room - 1]!.slice(0, -1)}…`] : lines;
  const x = middle ? i.x + i.w / 2 : i.x + (i.kind === 'TEXT' ? 0 : PADDING);
  const y = middle ? i.y + (i.h - shown.length * step) / 2 : i.y + (i.kind === 'TEXT' ? 0 : i.kind === 'FRAME' ? 6 : PADDING - 2);
  return (
    <text x={x} textAnchor={middle ? 'middle' : 'start'} fontFamily={FONT} fontSize={size} fontWeight={bold(i) ? 600 : 400} fill={i.kind === 'TEXT' ? STROKES[i.colour] : INK}>
      {shown.map((line, n) => (
        <tspan key={n} x={x} y={y + n * step + size}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
