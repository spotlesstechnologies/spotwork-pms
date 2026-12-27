import { describe, expect, it } from 'vitest';
import { riskLevel, riskScore, scoreOf } from '../../src/projects/risk-rules.js';

const RATINGS = ['LOW', 'MEDIUM', 'HIGH'] as const;

describe('risk levels', () => {
  it('rise with likelihood and impact alike', () => {
    const grid = RATINGS.map((l) => RATINGS.map((i) => riskLevel(riskScore(l, i))));
    expect(grid).toEqual([
      ['LOW', 'LOW', 'MEDIUM'],
      ['LOW', 'MEDIUM', 'HIGH'],
      ['MEDIUM', 'HIGH', 'HIGH'],
    ]);
  });

  it('are what the database filter selects', () => {
    for (const score of [1, 2, 3, 4, 6, 9]) {
      const matching = RATINGS.filter((level) => {
        const { gte = 0, lt = Infinity } = scoreOf(level) as { gte?: number; lt?: number };
        return score >= gte && score < lt;
      });
      expect(matching).toEqual([riskLevel(score)]);
    }
  });
});
