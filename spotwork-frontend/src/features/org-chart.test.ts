import { expect, it } from 'vitest';
import { above, chartTree } from '@/shared/work/org-chart-tree';

const person = (id: string, managerId: string | null = null) => ({ id, managerId, firstName: id, lastName: '' });

it('puts people under their manager, by name, and counts everyone below', () => {
  const [top, ...rest] = chartTree([person('cleo', 'ada'), person('ada'), person('ben', 'ada'), person('dan', 'cleo')]);
  expect(rest).toEqual([]);
  expect(top).toMatchObject({ person: { id: 'ada' }, below: 3 });
  expect(top!.reports.map((r) => [r.person.id, r.below])).toEqual([['ben', 0], ['cleo', 1]]);
});

it('puts someone whose manager is not shown at the top', () => {
  expect(chartTree([person('eve', 'hidden')]).map((n) => n.person.id)).toEqual(['eve']);
});

it('leaves nobody out when people manage each other in a circle', () => {
  const [top] = chartTree([person('a', 'c'), person('b', 'a'), person('c', 'b')]);
  expect(top!.below).toBe(2);
  expect(above([person('a', 'c'), person('b', 'a'), person('c', 'b')], 'a')).toEqual(['c', 'b']);
});
