export type Cell = string | number | null | undefined;

/** A cell that begins like a formula would be run by a spreadsheet, so it is marked as text. */
const cell = (value: Cell) => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
/** The mark at the start makes Excel read accents correctly. */
export const csvOf = (rows: Cell[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
