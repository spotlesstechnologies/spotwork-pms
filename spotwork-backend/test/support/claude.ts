import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Turn {
  text?: string;
  calls?: { name: string; input: unknown }[];
  stop?: string;
  /** Answers with this status instead. */
  fail?: number;
  /** Writes the text and then never finishes. */
  hang?: boolean;
}

/** Speaks as much of Anthropic's Messages API as SpotWork uses, and says what it was told to. Never the real one. */
export async function fakeClaude() {
  const state = { turns: [] as Turn[], asked: [] as any[], closed: 0 };
  let calls = 0;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString()));
    req.on('end', () => {
      state.asked.push(JSON.parse(body));
      const turn = state.turns.shift() ?? { text: 'Nothing more to say.' };
      res.on('close', () => {
        if (!res.writableFinished) state.closed++;
      });
      if (turn.fail) {
        res.writeHead(turn.fail, { 'content-type': 'application/json', 'x-should-retry': 'false' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'secret details of the failure' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
      let index = 0;
      const block = (start: object, deltas: object[]) => {
        send('content_block_start', { index, content_block: start });
        for (const delta of deltas) send('content_block_delta', { index, delta });
        send('content_block_stop', { index: index++ });
      };
      block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'signature_delta', signature: `sig-${state.asked.length}` }]);
      if (turn.text) block({ type: 'text', text: '' }, (turn.text.match(/.{1,12}/gs) ?? []).map((text) => ({ type: 'text_delta', text })));
      if (turn.hang) return;
      for (const c of turn.calls ?? []) block({ type: 'tool_use', id: `toolu_${++calls}`, name: c.name, input: {} }, [{ type: 'input_json_delta', partial_json: JSON.stringify(c.input) }]);
      send('message_delta', { delta: { stop_reason: turn.stop ?? (turn.calls ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage: { output_tokens: 20 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    state,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  };
}
