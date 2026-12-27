import { expect, it } from 'vitest';
import { safeNext } from '@/shared/account/sign-in';

it.each([
  ['/people?page=2', '/people?page=2'],
  [null, '/'],
  ['https://evil.example/x', '/'],
  ['//evil.example/x', '/'],
  ['/\\evil.example', '/'],
  ['javascript:alert(1)', '/'],
])('sends %s to %s after sign-in', (next, expected) => {
  expect(safeNext(next)).toBe(expected);
});
