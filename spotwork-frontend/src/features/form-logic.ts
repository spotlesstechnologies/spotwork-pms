import type { Schemas } from '@/shared/lib/api';

export const FORM_VIEWS = ['to_answer', 'managed', 'all'] as const;
export type FormsView = (typeof FORM_VIEWS)[number];

export type Question = Schemas['QuestionDto'];
export type Answers = Record<string, string | number | string[]>;

/** The same as in the API, which decides: src/forms/questions.ts. */
export const choicesOf = (q: Question): string[] | null =>
  q.type === 'CHOICE' || q.type === 'CHOICES' ? q.options : q.type === 'YES_NO' ? ['Yes', 'No'] : q.type === 'RATING' ? ['1', '2', '3', '4', '5'] : null;

/** The questions to show, given what was answered so far. A hidden one hides those that depend on it. */
export function asked(questions: Question[], answers: Answers): Question[] {
  const shown: Question[] = [];
  for (const q of questions) {
    if (q.showIf) {
      const on = shown.find((s) => s.id === q.showIf!.questionId);
      const given = on && answers[on.id];
      const values = Array.isArray(given) ? given : given === undefined ? [] : [String(given)];
      if (!q.showIf.answers.some((a) => values.includes(a))) continue;
    }
    shown.push(q);
  }
  return shown;
}

/** Another place in the list, and with no condition left on a question that now comes later. */
export function moved(questions: Question[], from: number, to: number): Question[] {
  if (to < 0 || to >= questions.length || from === to) return questions;
  const next = [...questions];
  next.splice(to, 0, ...next.splice(from, 1));
  return sound(next);
}

/** Drops conditions that no longer make sense, after a question or an answer was removed. */
export function sound(questions: Question[]): Question[] {
  const earlier = new Map<string, Question>();
  return questions.map((q) => {
    const on = q.showIf && earlier.get(q.showIf.questionId);
    const answers = (on && choicesOf(on) ? q.showIf!.answers.filter((a) => choicesOf(on)!.includes(a)) : []);
    const kept: Question = q.showIf ? { ...q, showIf: answers.length ? { ...q.showIf, answers } : null } : q;
    earlier.set(q.id, kept);
    return kept;
  });
}

/** Not one that is in use already. */
export function newId(questions: Question[]): string {
  let n = questions.length + 1;
  while (questions.some((q) => q.id === `q${n}`)) n++;
  return `q${n}`;
}
