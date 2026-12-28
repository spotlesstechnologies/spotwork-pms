import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { csv } from '../common/csv.js';
import { xlsx } from '../common/xlsx.js';
import type { ExportFormat, ReportResultDto } from './analytics.dto.js';
import type { Dimension, Unit } from './metrics.js';

export interface ExportedFile {
  type: string;
  name: string;
  body: Buffer;
}

const HEAD: Record<Dimension, string> = { TOTAL: '', WEEK: 'Week', MONTH: 'Month', ORGANISATION: 'Organisation', DEPARTMENT: 'Department', PROJECT: 'Project', PERSON: 'Person' };
const UNIT: Record<Unit, string> = { COUNT: '', PERCENT: ' (%)', DAYS: ' (days)', HOURS: ' (hours)' };
const day = (d: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
const about = (r: ReportResultDto) => `${day(r.from)} to ${day(r.to)}`;

/** The definitions go with the figures, so that they still mean the same to whoever receives them. */
export async function exportReport(format: ExportFormat, title: string, r: ReportResultDto): Promise<ExportedFile> {
  const name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'report'}-${r.to.toISOString().slice(0, 10)}.${format.toLowerCase()}`;
  const head = [HEAD[r.by], ...r.columns.map((c) => c.name + UNIT[c.unit])];
  const rows = r.rows.map((row) => [row.label, ...row.values]);
  const total = r.by === 'TOTAL' ? [] : [['Overall', ...r.totals]];
  switch (format) {
    case 'CSV':
      return { type: 'text/csv; charset=utf-8', name, body: Buffer.from(csv(head, [...rows, ...total])) };
    case 'XLSX':
      return {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        name,
        body: xlsx([
          { name: 'Report', rows: [head, ...rows, ...total] },
          { name: 'About', rows: [['Report', title], ['Period', about(r)], [], ['Figure', 'How it is worked out'], ...r.columns.map((c) => [c.name, c.about])] },
        ]),
      };
    case 'PDF':
      return { type: 'application/pdf', name, body: await pdf(title, r, head, rows, total) };
  }
}

const require = createRequire(import.meta.url);
/** The fonts built into PDF know neither the naira sign nor the letters of Yoruba and Igbo. */
const font = (style: '' | '-Bold') => require.resolve(`dejavu-fonts-ttf/ttf/DejaVuSans${style}.ttf`);
const INK = '#111827';
const SOFT = '#4b5563';
const RULE = '#d1d5db';

type Row = (string | number | null)[];
async function pdf(title: string, r: ReportResultDto, head: string[], rows: Row[], total: Row[]): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: head.length > 4 ? 'landscape' : 'portrait', margin: 48, bufferPages: true, info: { Title: title } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
  });
  doc.registerFont('text', font('')).registerFont('bold', font('-Bold'));
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 20;
  const first = Math.max(width * 0.32, width - (head.length - 1) * 120);
  const other = (width - first) / Math.max(1, head.length - 1);

  doc.font('bold').fontSize(16).fillColor(INK).text(title);
  doc.font('text').fontSize(9).fillColor(SOFT).text(about(r)).moveDown(1.5);

  const line = (cells: Row, bold: boolean) => {
    doc.font(bold ? 'bold' : 'text').fontSize(8.5).fillColor(INK);
    const texts = cells.map((c) => (typeof c === 'number' ? c.toLocaleString('en-GB') : (c ?? '–')));
    const height = Math.max(...texts.map((t, i) => doc.heightOfString(t, { width: (i ? other : first) - 8 }))) + 9;
    if (doc.y + height > bottom()) {
      doc.addPage();
      if (!bold) line(head, true);
      doc.font(bold ? 'bold' : 'text').fontSize(8.5).fillColor(INK);
    }
    const y = doc.y;
    texts.forEach((t, i) => doc.text(t, i ? left + first + (i - 1) * other + 8 : left, y + 4, { width: (i ? other : first) - 8, align: i ? 'right' : 'left' }));
    doc.moveTo(left, y + height).lineTo(left + width, y + height).lineWidth(0.5).strokeColor(RULE).stroke();
    doc.x = left;
    doc.y = y + height;
  };
  line(head, true);
  for (const row of rows) line(row, false);
  for (const row of total) line(row, true);
  if (r.truncated) doc.moveDown().font('text').fontSize(8.5).fillColor(SOFT).text(`Only the first ${r.rows.length} rows are shown.`, left);

  doc.moveDown(1.5).font('bold').fontSize(10).fillColor(INK).text('How each figure is worked out', left, undefined, { width });
  for (const c of r.columns) {
    doc.moveDown(0.5).font('bold').fontSize(8.5).fillColor(INK).text(c.name, { width });
    doc.font('text').fillColor(SOFT).text(c.about, { width });
  }
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    // Writing below the margin would otherwise begin another page.
    doc.page.margins.bottom = 0;
    doc.font('text').fontSize(8).fillColor(SOFT).text(`Page ${i + 1} of ${count}`, left, doc.page.height - 36, { width, align: 'right', lineBreak: false });
  }
  doc.end();
  return finished;
}
