/** Months are "2027-01" and days "2027-01-31", as in the company's calendar. */
const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number);
  return iso(Date.UTC(year!, m! - 1 + by, 1)).slice(0, 7);
}

/** Whole weeks from Monday that cover the month: four, five or six of them. */
export function weeksOf(month: string): string[][] {
  const first = Date.parse(`${month}-01`);
  const last = Date.parse(`${shiftMonth(month, 1)}-01`) - DAY;
  const weeks: string[][] = [];
  for (let monday = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY; monday <= last; monday += 7 * DAY) {
    weeks.push(Array.from({ length: 7 }, (_, i) => iso(monday + i * DAY)));
  }
  return weeks;
}
