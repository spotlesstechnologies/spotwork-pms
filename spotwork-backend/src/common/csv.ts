type Cell = string | number | null | undefined;

/** For spreadsheets. A cell that begins like a formula would otherwise be run by them. */
const cell = (value: Cell): string => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** With the mark that makes Excel read accents correctly. */
export const csv = (head: string[], rows: Cell[][]): string => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
