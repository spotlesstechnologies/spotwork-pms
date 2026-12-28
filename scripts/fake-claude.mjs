// Stands in for Anthropic while the whole platform is tested, so that no test spends money or sends anything out.
// Answers a few set questions with set answers. Started only by `node scripts/dev.mjs --e2e`.
import { createServer } from 'node:http';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;

function reply(messages) {
  const last = messages.at(-1).content;
  if (last[0].type === 'tool_result') return last[0].is_error ? { text: `That did not work: ${last[0].content}` } : { text: 'I wrote it down for you. Have a look, and keep it if it helps.' };
  const asked = last.at(-1).text;
  if (/action items/i.test(asked)) return { text: 'Let me write that down.', call: { name: 'suggest_note', input: { title: 'Action items of the review', kind: 'MEETING', text: 'Zainab: test the address form.\nSeun: ask the bank for a date.' } } };
  if (/story/i.test(asked)) return { text: Array.from({ length: 200 }, (_, i) => `Part ${i + 1} of a long story.`).join(' '), slowly: true };
  return { text: '## Today\n\n- **Finish** the address form, [EAT-1](/tasks/EAT-1)\n- Answer the [design review](https://elsewhere.example)\n\n| Task | Due |\n|---|---|\n| EAT-1 | Friday |\n\n![x](https://elsewhere.example/picture.png)' };
}

createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', async () => {
    const { text, call, slowly } = reply(JSON.parse(body).messages);
    let open = true;
    res.on('close', () => (open = false));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, data = {}) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { id: 'msg', type: 'message', role: 'assistant', model: 'fake', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 1 } } });
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (const part of text.match(/.{1,20}/gs)) {
      if (!open) return;
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: part } });
      await wait(slowly ? 150 : 5);
    }
    send('content_block_stop', { index: 0 });
    if (call) {
      send('content_block_start', { index: 1, content_block: { type: 'tool_use', id: `toolu_${++calls}`, name: call.name, input: {} } });
      send('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: JSON.stringify(call.input) } });
      send('content_block_stop', { index: 1 });
    }
    send('message_delta', { delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 80 } });
    send('message_stop');
    res.end();
  });
}).listen(Number(process.env.PORT), '127.0.0.1');
