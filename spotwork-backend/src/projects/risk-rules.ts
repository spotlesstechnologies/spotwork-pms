import type { RiskRating } from '../generated/prisma/client.js';

const WEIGHT: Record<RiskRating, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

export const riskScore = (likelihood: RiskRating, impact: RiskRating) => WEIGHT[likelihood] * WEIGHT[impact];

/** High needs one side high and the other at least medium. */
export const riskLevel = (score: number): RiskRating => (score >= 6 ? 'HIGH' : score >= 3 ? 'MEDIUM' : 'LOW');

/** The scores that make a level, for database filters. Agrees with `riskLevel`. */
export const scoreOf = (level: RiskRating) => ({ LOW: { lt: 3 }, MEDIUM: { gte: 3, lt: 6 }, HIGH: { gte: 6 } })[level];
