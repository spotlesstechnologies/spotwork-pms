import { bullets, checks, doc, grid, type RichNode, steps, title, words } from '../common/rich-text.js';

export interface PageTemplate {
  key: string;
  name: string;
  about: string;
  content: RichNode;
}

/** Ways to begin a page. They hold headings and hints, never rules of the company. */
export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    key: 'procedure',
    name: 'Standard operating procedure',
    about: 'How something is done, step by step',
    content: doc(
      title('Purpose'), words('What this procedure is for, in one or two sentences.'),
      title('Who does it'), bullets('Responsible:', 'To be informed:'),
      title('What is needed'), bullets(''),
      title('Steps'), steps('', '', ''),
      title('When something goes wrong'), words('Whom to call, and what to do first.'),
    ),
  },
  {
    key: 'policy',
    name: 'Policy',
    about: 'What is expected of everyone, and why',
    content: doc(
      title('In short'), words(''),
      title('Whom it concerns'), words(''),
      title('What is expected'), bullets('', ''),
      title('Exceptions'), words('Who can allow one, and how to ask.'),
      title('Questions'), words('Whom to ask.'),
      grid(['Owner', 'Valid from', 'To be looked at again'], ['', '', '']),
    ),
  },
  {
    key: 'technical',
    name: 'Technical documentation',
    about: 'How a system works and how to run it',
    content: doc(
      title('Overview'), words(''),
      title('How it fits together'), words(''),
      title('Set up'), steps(''), { type: 'codeBlock', attrs: { language: 'bash' }, content: [{ type: 'text', text: '# commands' }] },
      title('Settings'), grid(['Name', 'Meaning', 'Usual value'], ['', '', '']),
      title('Known problems'), bullets(''),
    ),
  },
  {
    key: 'training',
    name: 'Training',
    about: 'What someone learns, and how they practise it',
    content: doc(title('What you will be able to do'), bullets('', ''), title('Before you begin'), checks('', ''), title('Lessons'), steps('', '', ''), title('Try it yourself'), words(''), title('Where to get help'), words('')),
  },
  {
    key: 'faq',
    name: 'Questions and answers',
    about: 'What people keep asking',
    content: doc(title('First question?', 3), words(''), title('Second question?', 3), words(''), title('Third question?', 3), words('')),
  },
  {
    key: 'project',
    name: 'Project documentation',
    about: 'What a project is for and what was decided',
    content: doc(title('Goal'), words(''), title('What it covers'), bullets(''), title('What it leaves out'), bullets(''), title('Decisions'), grid(['Date', 'Decision', 'Why', 'Decided by'], ['', '', '', '']), title('Open questions'), checks('')),
  },
];
