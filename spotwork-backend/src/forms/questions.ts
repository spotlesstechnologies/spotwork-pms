import { badRequest } from '../common/errors.js';

export const QUESTION_TYPES = ['TEXT', 'LONG_TEXT', 'CHOICE', 'CHOICES', 'YES_NO', 'RATING', 'NUMBER', 'DATE'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface Question {
  /** Stays the same when the question is moved or reworded. */
  id: string;
  type: QuestionType;
  label: string;
  hint: string;
  required: boolean;
  /** For CHOICE and CHOICES. */
  options: string[];
  /** Asked only when an earlier question was answered so. */
  showIf: { questionId: string; answers: string[] } | null;
}
export type Answer = string | number | string[];
export type Answers = Record<string, Answer>;

export const YES_NO = ['Yes', 'No'];
/** What can be chosen, for the questions with a fixed set of answers. */
export const choicesOf = (q: Question): string[] | null =>
  q.type === 'CHOICE' || q.type === 'CHOICES' ? q.options : q.type === 'YES_NO' ? YES_NO : q.type === 'RATING' ? ['1', '2', '3', '4', '5'] : null;

const wrong = (n: number, what: string) => badRequest('INVALID_QUESTION', `Question ${n}: ${what}`);

/** Refuses a set of questions that could not be answered. */
export function checkQuestions(questions: Question[]) {
  const earlier = new Map<string, Question>();
  questions.forEach((q, i) => {
    const n = i + 1;
    if (earlier.has(q.id)) throw wrong(n, 'it is there twice.');
    const chosen = q.type === 'CHOICE' || q.type === 'CHOICES';
    if (chosen && (q.options.length < 2 || new Set(q.options).size !== q.options.length)) throw wrong(n, 'give at least two different answers to choose from.');
    if (!chosen && q.options.length) throw wrong(n, 'only questions with a choice have answers to choose from.');
    if (q.showIf) {
      const { questionId, answers } = q.showIf;
      const on = earlier.get(questionId);
      const known = on && choicesOf(on);
      if (!known) throw wrong(n, 'it can only depend on an earlier question with answers to choose from.');
      if (!answers.length || answers.some((a) => !known.includes(a))) throw wrong(n, 'choose which answers it depends on.');
    }
    earlier.set(q.id, q);
  });
}

/** Whether a question is asked, given the answers before it. */
export function isAsked(q: Question, answers: Answers): boolean {
  if (!q.showIf) return true;
  const given = answers[q.showIf.questionId];
  const values = Array.isArray(given) ? given : given === undefined ? [] : [String(given)];
  return q.showIf.answers.some((a) => values.includes(a));
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/** Keeps the answers to the questions that were asked, each checked against its question. */
export function checkAnswers(questions: Question[], input: Record<string, unknown>): Answers {
  const answers: Answers = {};
  questions.forEach((q, i) => {
    // An answer to a question that was hidden again is not kept.
    if (!isAsked(q, answers)) return;
    const value = Object.hasOwn(input, q.id) ? input[q.id] : undefined;
    if (isEmpty(value)) {
      if (q.required) throw badRequest('ANSWER_NEEDED', `Question ${i + 1} needs an answer.`);
      return;
    }
    answers[q.id] = read(q, value, i + 1);
  });
  if (!Object.keys(answers).length) throw badRequest('ANSWER_NEEDED', 'Answer at least one question.');
  return answers;
}

function read(q: Question, value: unknown, n: number): Answer {
  const no = (what: string) => badRequest('INVALID_ANSWER', `Question ${n}: ${what}`);
  switch (q.type) {
    case 'TEXT':
    case 'LONG_TEXT': {
      const most = q.type === 'TEXT' ? 300 : 5000;
      if (typeof value !== 'string' || !value.trim() || value.length > most) throw no(`write up to ${most} characters.`);
      return value.trim();
    }
    case 'CHOICE':
    case 'YES_NO':
      if (typeof value !== 'string' || !choicesOf(q)!.includes(value)) throw no('choose one of the answers.');
      return value;
    case 'CHOICES':
      if (!Array.isArray(value) || value.some((v) => !q.options.includes(v as string))) throw no('choose from the answers.');
      // In the order of the question, each once.
      return q.options.filter((o) => value.includes(o));
    case 'RATING':
      if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) throw no('choose from 1 to 5.');
      return value as number;
    case 'NUMBER':
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e12) throw no('write a number.');
      return value;
    case 'DATE':
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw no('choose a date.');
      return value;
  }
}

export const written = (a: Answer | undefined): string => (a === undefined ? '' : Array.isArray(a) ? a.join(', ') : String(a));

export interface Tally {
  answered: number;
  /** For questions with a fixed set of answers. Several can be chosen in CHOICES, so they may add up to more than the answers. */
  counts: { answer: string; count: number }[];
  average: number | null;
  lowest: number | null;
  highest: number | null;
}

export function tally(q: Question, responses: Answers[]): Tally {
  const given = responses.flatMap((r) => (r[q.id] === undefined ? [] : [r[q.id]!]));
  const numbers = q.type === 'RATING' || q.type === 'NUMBER' ? (given as number[]) : [];
  return {
    answered: given.length,
    counts: (choicesOf(q) ?? []).map((answer) => ({ answer, count: given.filter((g) => (Array.isArray(g) ? g.includes(answer) : String(g) === answer)).length })),
    average: numbers.length ? Math.round((numbers.reduce((a, b) => a + b, 0) / numbers.length) * 100) / 100 : null,
    lowest: numbers.length ? Math.min(...numbers) : null,
    highest: numbers.length ? Math.max(...numbers) : null,
  };
}
