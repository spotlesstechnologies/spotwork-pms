import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { ApiError, type Schemas, stream } from '@/shared/lib/api';
import type { About } from './about';

/** An answer on its way. It goes on when its page is closed, so coming back shows it again. */
export interface Live {
  question: string;
  text: string;
  steps: string[];
  stop: () => void;
}
export const NEW = 'new';
export const useAnswers = create<Record<string, Live>>(() => ({}));

type Line = { type: 'start'; conversationId: string } | { type: 'step'; label: string } | { type: 'text'; text: string } | { type: 'done' } | { type: 'error' };

const drop = (key: string) =>
  useAnswers.setState((s) => {
    const rest = { ...s };
    delete rest[key];
    return rest;
  }, true);
const change = (key: string, to: (l: Live) => Partial<Live>) => useAnswers.setState((s) => (s[key] ? { [key]: { ...s[key], ...to(s[key]) } } : s));

export const conversationKey = (id: string) => ['ai', 'conversation', id];

/** Fails when the question was not taken. What goes wrong later is part of the conversation. */
export async function ask(queries: QueryClient, { conversationId, text, about, onStart }: { conversationId?: string; text: string; about?: About; onStart?: (id: string) => void }): Promise<void> {
  const stopper = new AbortController();
  let key = conversationId ?? NEW;
  useAnswers.setState({ [key]: { question: text, text: '', steps: [], stop: () => stopper.abort() } });
  let begun = false;
  let ended = false;
  const hear = (line: Line) => {
    if (line.type === 'start') {
      begun = true;
      if (key === line.conversationId) return;
      const live = useAnswers.getState()[key];
      drop(key);
      key = line.conversationId;
      if (live) useAnswers.setState({ [key]: live });
      // It is in the list from its beginning, for whoever leaves and comes back.
      void queries.invalidateQueries({ queryKey: ['ai', 'conversations'] });
      onStart?.(key);
    } else if (line.type === 'step') change(key, (l) => (l.steps.includes(line.label) ? {} : { steps: [...l.steps, line.label] }));
    else if (line.type === 'text') change(key, (l) => ({ text: l.text + line.text }));
    else ended = true;
  };
  try {
    const response = await stream('/ai/messages', { method: 'POST', body: { conversationId, text, about } satisfies Schemas['AskAiDto'], signal: stopper.signal });
    await eachLine(response, (line) => hear(JSON.parse(line) as Line));
    if (!ended) throw new ApiError(0, 'BROKEN_OFF', 'The connection was lost while the answer was being written.');
  } catch (error) {
    if (!begun && !stopper.signal.aborted) {
      drop(key);
      throw error;
    }
  }
  if (begun) {
    // The server notes that an answer was stopped a moment after the connection has closed.
    if (!ended) await new Promise((r) => setTimeout(r, 600));
    await queries.invalidateQueries({ queryKey: ['ai'] });
  }
  drop(key);
}

export async function eachLine(response: Response, hear: (line: string) => void): Promise<void> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    lines.filter(Boolean).forEach(hear);
  }
  if (rest) hear(rest);
}
