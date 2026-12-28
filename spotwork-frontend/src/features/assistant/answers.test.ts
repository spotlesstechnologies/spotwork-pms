import { expect, it } from 'vitest';
import { readAbout } from './about';
import { eachLine } from './answers';

it('reads whole lines, however the pieces arrive', async () => {
  const bytes = new TextEncoder().encode('{"text":"Zażółć"}\n\n{"b":2}\n{"c":3}');
  const response = new Response(new ReadableStream({ start: (c) => { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close(); } }));
  const heard: string[] = [];
  await eachLine(response, (l) => heard.push(l));
  expect(heard).toEqual(['{"text":"Zażółć"}', '{"b":2}', '{"c":3}']);
});

it('takes only what it knows from an address', () => {
  expect(readAbout('task:EAT-4')).toEqual({ kind: 'TASK', id: 'EAT-4' });
  for (const bad of [undefined, ['task:EAT-4'], 'person:abc', 'task:', 'task:a b c', 'constructor:abc']) expect(readAbout(bad)).toBeUndefined();
});
