/** Whole percentages that always add up to 100, by giving what rounding lost to the largest remainders. */
export function percentages(counts: number[]): number[] {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((n) => (n / total) * 100);
  const whole = exact.map(Math.floor);
  const left = 100 - whole.reduce((sum, n) => sum + n, 0);
  const order = exact.map((n, i) => [n - whole[i]!, i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order.slice(0, left)) whole[i]! += 1;
  return whole;
}

/** The week of the year, counted from Monday, in which 4 January is always in week 1. */
export function weekNumber(day: string): number {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  return Math.ceil(((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}
