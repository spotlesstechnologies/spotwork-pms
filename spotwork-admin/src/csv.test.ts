import { expect, test } from 'vitest';
import { csvOf } from './features/csv';

test('cells are quoted, empty ones stay empty, and formulas become text', () => {
  expect(csvOf([['Say "hi"', null, 3], ['=1+1', '@x', -2]])).toBe('\uFEFF"Say ""hi""","","3"\r\n"\'=1+1","\'@x","-2"\r\n');
});
