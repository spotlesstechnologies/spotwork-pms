import type { FormKind } from '../generated/prisma/client.js';
import type { Question, QuestionType } from './questions.js';

export interface FormTemplate {
  key: string;
  title: string;
  intro: string;
  kind: FormKind;
  anonymous: boolean;
  questions: Question[];
}

const ask = (id: string, type: QuestionType, label: string, rest: Partial<Question> = {}): Question => ({ id, type, label, hint: '', required: false, options: [], showIf: null, ...rest });
const must = { required: true };

/** Starting points. Whoever uses one changes it as they like before it opens. */
export const FORM_TEMPLATES: FormTemplate[] = [
  {
    key: 'pulse',
    title: 'How is work going?',
    intro: 'A few questions about the last weeks.',
    kind: 'SURVEY',
    anonymous: true,
    questions: [
      ask('mood', 'RATING', 'How do you feel about your work at the moment?', { ...must, hint: '1 is badly, 5 is very well.' }),
      ask('load', 'CHOICE', 'How is the amount of work?', { ...must, options: ['Too little', 'About right', 'Too much'] }),
      ask('drop', 'TEXT', 'What could be taken off your plate?', { showIf: { questionId: 'load', answers: ['Too much'] } }),
      ask('better', 'LONG_TEXT', 'What one thing would make work better?'),
    ],
  },
  {
    key: 'incident',
    title: 'Report an incident',
    intro: 'For anything that harmed someone or something, or nearly did. If anyone is in danger, call for help first.',
    kind: 'INCIDENT',
    anonymous: false,
    questions: [
      ask('what', 'LONG_TEXT', 'What happened?', must),
      ask('when', 'DATE', 'On which day?', must),
      ask('where', 'TEXT', 'Where?', must),
      ask('hurt', 'YES_NO', 'Was anyone hurt?', must),
      ask('care', 'LONG_TEXT', 'What care did they get?', { ...must, showIf: { questionId: 'hurt', answers: ['Yes'] } }),
      ask('kind', 'CHOICE', 'What kind of incident was it?', { options: ['Injury or illness', 'Property or equipment', 'Information or systems', 'Conduct', 'Other'] }),
      ask('done', 'LONG_TEXT', 'What was done about it so far?'),
    ],
  },
  {
    key: 'training',
    title: 'Feedback on a training',
    intro: 'It helps to make the next one better.',
    kind: 'SURVEY',
    anonymous: false,
    questions: [
      ask('useful', 'RATING', 'How useful was it for your work?', { ...must, hint: '1 is not at all, 5 is very.' }),
      ask('pace', 'CHOICE', 'How was the pace?', { options: ['Too slow', 'Right', 'Too fast'] }),
      ask('missing', 'LONG_TEXT', 'What was missing?'),
    ],
  },
  {
    key: 'poll',
    title: 'A quick question',
    intro: '',
    kind: 'POLL',
    anonymous: false,
    questions: [ask('choice', 'CHOICE', 'Which do you prefer?', { ...must, options: ['The first', 'The second'] })],
  },
];
