import type { StatusCategory } from '../generated/prisma/client.js';
import { isClosed } from './workflow.js';

export interface Step {
  key: string;
  name: string;
  category: StatusCategory;
  next: string[];
}

/** What is wrong with a workflow, in words, or null. A sound one never traps a task. */
export function workflowProblem(steps: Step[]): string | null {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  if (byKey.size !== steps.length) return 'Two statuses share a key.';
  if (new Set(steps.map((s) => s.name.toLowerCase())).size !== steps.length) return 'Two statuses have the same name.';
  if (!steps.some((s) => s.category === 'TODO')) return 'Keep at least one status that is ready to start. New tasks begin there.';
  if (!steps.some((s) => s.category === 'DONE')) return 'Keep at least one finished status.';
  for (const s of steps) {
    if (s.next.includes(s.key)) return `${s.name} cannot lead to itself.`;
    if (s.next.some((k) => !byKey.has(k))) return `${s.name} leads to a status that does not exist.`;
  }
  const keys = (match: (s: Step) => boolean) => steps.filter(match).map((s) => s.key);
  const reached = follow(keys((s) => s.category === 'BACKLOG' || s.category === 'TODO'), (k) => byKey.get(k)!.next);
  const lost = steps.find((s) => !reached.has(s.key));
  if (lost) return `Tasks could never reach ${lost.name}. Let another status move to it.`;
  const finishing = follow(keys((s) => s.category === 'DONE'), (k) => keys((s) => s.next.includes(k)));
  const stuck = steps.find((s) => !isClosed(s.category) && !finishing.has(s.key));
  if (stuck) return `Tasks in ${stuck.name} could never be finished. Let it move towards a finished status.`;
  return null;
}

/** Everything reachable from some keys, themselves included. */
function follow(from: string[], next: (key: string) => string[]): Set<string> {
  const seen = new Set(from);
  for (const key of seen) for (const k of next(key)) seen.add(k);
  return seen;
}

/**
 * Open work may only stay open, and closed work keep its outcome. So editing a
 * workflow never finishes, reopens or cancels a task, or changes a sprint's figures.
 */
export const sameOutcome = (a: StatusCategory, b: StatusCategory) => a === b || (!isClosed(a) && !isClosed(b));
