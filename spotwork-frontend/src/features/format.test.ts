import { expect, it } from 'vitest';
import { formatLength, formatSize } from '@/shared/lib/format';

it('writes sizes and lengths as people say them', () => {
  expect([1, 999, 1000, 340_000, 1_048_576, 26_214_400].map(formatSize)).toEqual(['1 byte', '999 bytes', '1 KB', '332 KB', '1 MB', '25 MB']);
  expect([5, 65, 600].map(formatLength)).toEqual(['0:05', '1:05', '10:00']);
});
