import { describe, expect, it } from 'vitest';
import { asked, moved, newId, type Question, sound } from './form-logic';

const q = (id: string, rest: Partial<Question> = {}): Question => ({ id, type: 'TEXT', label: id, hint: '', required: false, options: [], showIf: null, ...rest });
const ids = (list: Question[]) => list.map((x) => x.id);
const form = [q('hurt', { type: 'YES_NO' }), q('care', { type: 'CHOICE', options: ['Doctor', 'None'], showIf: { questionId: 'hurt', answers: ['Yes'] } }), q('who', { showIf: { questionId: 'care', answers: ['Doctor'] } })];

describe('questions that depend on others', () => {
  it('appear with the answer they depend on, and go with it', () => {
    expect(ids(asked(form, {}))).toEqual(['hurt']);
    expect(ids(asked(form, { hurt: 'Yes', care: 'Doctor' }))).toEqual(['hurt', 'care', 'who']);
    // An answer given before its question was hidden counts for nothing.
    expect(ids(asked(form, { hurt: 'No', care: 'Doctor' }))).toEqual(['hurt']);
  });
  it('lose the condition when they are moved before it, or it is removed', () => {
    expect(moved(form, 1, 0)[0]).toMatchObject({ id: 'care', showIf: null });
    expect(moved(form, 0, -1)).toBe(form);
    expect(sound(form.slice(1)).map((x) => x.showIf)).toEqual([null, { questionId: 'care', answers: ['Doctor'] }]);
    expect(sound([form[0]!, { ...form[1]!, options: ['Nurse', 'None'] }, form[2]!])[2]!.showIf).toBeNull();
  });
});

it('a new question never takes the id of another', () => {
  expect(newId([q('q1'), q('q3'), q('x')])).toBe('q4');
  expect(newId([q('q2')])).toBe('q3');
});
