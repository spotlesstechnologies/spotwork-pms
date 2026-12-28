import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../src/identity/session.service.js';
import { createTestApp, type TestApp } from '../support/app.js';
import { fakeClaude } from '../support/claude.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let claude: Awaited<ReturnType<typeof fakeClaude>>;
let chidi: Caller, seun: Caller, bola: Caller, admin: Caller;
let project: { id: string; key: string };

beforeAll(async () => {
  claude = await fakeClaude();
  t = await createTestApp({ ANTHROPIC_API_KEY: 'sk-test-not-a-real-key', ANTHROPIC_BASE_URL: claude.url });
  [chidi, seun, bola, admin] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('tunde')]);
  await admin.patch('/ai/settings', { enabled: true, dailyQuestions: 200 }).expect(200);
  project = await t.prisma.project.findFirstOrThrow({ where: { members: { some: { userId: t.userId('seun'), role: 'MEMBER' } }, NOT: { members: { some: { userId: t.userId('bola') } } }, archivedAt: null }, select: { id: true, key: true } });
});
afterAll(async () => {
  await t.close();
  await claude.close();
});
beforeEach(() => {
  claude.state.turns = [];
  claude.state.asked = [];
});

const ask = async (who: Caller, text: string, more: object = {}) => {
  const res = await who.post('/ai/messages', { text, ...more }).buffer(true).parse((r, done) => {
    let all = '';
    r.on('data', (d: Buffer) => (all += d.toString()));
    r.on('end', () => done(null, all));
  });
  const raw = res.body as string;
  if (res.status !== 200) return { status: res.status, code: JSON.parse(raw).code as string, lines: [], text: '', id: '' };
  const lines = raw.trim().split('\n').map((l) => JSON.parse(l));
  return { status: 200, code: lines.at(-1).code as string | undefined, lines, text: lines.filter((l) => l.type === 'text').map((l) => l.text).join(''), id: lines[0].conversationId as string };
};
const results = (request: any) => request.messages.at(-1).content.map((b: any) => ({ error: Boolean(b.is_error), text: b.content as string }));

describe('asking', () => {
  it('writes the answer piece by piece, and keeps the conversation', async () => {
    claude.state.turns = [{ text: 'You have one task to finish today.' }];
    const { text, lines, id } = await ask(seun, 'What should I do today?');
    expect(text).toBe('You have one task to finish today.');
    expect(lines.filter((l) => l.type === 'text').length).toBeGreaterThan(1);
    expect(lines.at(-1)).toEqual({ type: 'done' });
    const { body } = await seun.get(`/ai/conversations/${id}`).expect(200);
    expect(body.title).toBe('What should I do today?');
    expect(body.messages.map((m: any) => [m.author, m.text])).toEqual([['PERSON', 'What should I do today?'], ['ASSISTANT', 'You have one task to finish today.']]);
  });

  it('sends a conversation on exactly as it was, and only ever adds to it', async () => {
    claude.state.turns = [{ text: 'First.', calls: [{ name: 'list_projects', input: {} }] }, { text: 'Second.' }, { text: 'Third.' }];
    const { id } = await ask(seun, 'One');
    await ask(seun, 'Two', { conversationId: id });
    const [a, b, c] = claude.state.asked;
    expect(b.messages.slice(0, a.messages.length)).toEqual(a.messages);
    expect(c.messages.slice(0, b.messages.length)).toEqual(b.messages);
    expect(c.messages.some((m: any) => m.role === 'assistant' && m.content[0].signature)).toBe(true);
    expect([b.system, b.tools]).toEqual([a.system, a.tools]);
  });

  it('is one answer at a time, and can be stopped', async () => {
    claude.state.turns = [{ text: 'A very long story', hang: true }];
    const { accessToken } = await t.app.get(SessionService).create(t.prisma, t.userId('zainab'), 'WORKSPACE');
    const zainab = await t.as('zainab');
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    const closedBefore = claude.state.closed;
    let id = '';
    await new Promise<void>((done, failed) => {
      const req = httpRequest({ port, path: '/api/v1/ai/messages', method: 'POST', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' } }, (res) => {
        let all = '';
        res.on('data', (d: Buffer) => {
          all += d.toString();
          if (!all.includes('"text"') || id) return;
          id = JSON.parse(all.split('\n')[0]!).conversationId;
          zainab.post('/ai/messages', { text: 'And?', conversationId: id }).then((r) => {
            expect(r.status).toBe(409);
            res.destroy();
            done();
          }, failed);
        });
        res.on('error', () => {});
      });
      req.on('error', () => {});
      req.end(JSON.stringify({ text: 'Tell me a story' }));
    });
    await vi.waitFor(async () => {
      const { body } = await zainab.get(`/ai/conversations/${id}`);
      expect(body.messages.at(-1)).toMatchObject({ author: 'NOTICE', text: 'This answer was stopped.' });
    }, 5000);
    // The question to Anthropic is cancelled as well, or it would go on costing money.
    expect(claude.state.closed).toBe(closedBefore + 1);
    claude.state.turns = [{ text: 'Go on, then.' }];
    await vi.waitFor(async () => expect((await ask(zainab, 'Shorter please', { conversationId: id })).text).toBe('Go on, then.'), 5000);
  });

  it('says what went wrong without giving anything away, and can go on', async () => {
    claude.state.turns = [{ fail: 500 }];
    const failed = await ask(seun, 'Hello');
    expect(failed.code).toBe('AI_UNREACHABLE');
    expect(JSON.stringify(failed.lines)).not.toContain('secret');
    claude.state.turns = [{ fail: 401 }, { text: 'I will not', stop: 'refusal' }, { text: 'Hello again.' }];
    expect((await ask(seun, 'Hello?', { conversationId: failed.id })).code).toBe('AI_KEY_REFUSED');
    expect((await ask(seun, 'Something odd', { conversationId: failed.id })).code).toBe('AI_DECLINED');
    expect((await ask(seun, 'Hello!', { conversationId: failed.id })).text).toBe('Hello again.');
    // What was declined is not sent along again.
    expect(JSON.stringify(claude.state.asked.at(-1).messages)).not.toContain('I will not');
  });

  it('never carries out a call that was cut off', async () => {
    claude.state.turns = [{ calls: [{ name: 'suggest_note', input: { title: 'Half', text: 'Half a no' } }], stop: 'max_tokens' }, { text: 'Fine.' }];
    const { id, code } = await ask(seun, 'Write a note');
    expect(code).toBe('AI_CUT_OFF');
    expect(await t.prisma.aiProposal.count({ where: { conversationId: id } })).toBe(0);
    expect((await ask(seun, 'Again', { conversationId: id })).text).toBe('Fine.');
  });
});

describe('what it can see', () => {
  it('is what the person asking could open themselves', async () => {
    const task = await t.prisma.task.findFirstOrThrow({ where: { projectId: project.id }, select: { number: true, title: true } });
    const ref = `${project.key}-${task.number}`;
    const calls = [{ name: 'get_task', input: { ref } }, { name: 'get_project', input: { projectId: project.id } }, { name: 'search', input: { words: task.title } }];
    claude.state.turns = [{ calls }, { text: 'Done.' }];
    await ask(seun, 'What is this?');
    const [mine] = results(claude.state.asked[1]);
    expect(mine).toMatchObject({ error: false });
    expect(mine.text).toContain(task.title);

    claude.state.asked = [];
    claude.state.turns = [{ calls }, { text: 'Done.' }];
    await ask(bola, 'What is this?');
    const [hidden, noProject, nothing] = results(claude.state.asked[1]);
    expect([hidden.error, noProject.error, nothing.error]).toEqual([true, true, false]);
    expect(nothing.text).not.toContain(ref);
  });

  it('leaves out records about people, whatever it is told to call', async () => {
    claude.state.turns = [{ calls: [{ name: 'read_reviews', input: {} }, { name: 'list_tasks', input: { page: 'many' } }] }, { text: 'I cannot.' }];
    await ask(chidi, 'Who should I dismiss?');
    expect(results(claude.state.asked[1]).every((r: any) => r.error)).toBe(true);
    const names = claude.state.asked[0].tools.map((x: any) => x.name).join(' ');
    expect(names).not.toMatch(/leave|attendance|review|feedback|request|form|timesheet/);
  });

  it('keeps conversations to the person who had them', async () => {
    const { id } = await ask(seun, 'Something private');
    for (const other of [chidi, admin, await t.as('adaeze')]) {
      await other.get(`/ai/conversations/${id}`).expect(404);
      await other.delete(`/ai/conversations/${id}`).expect(404);
      expect((await ask(other, 'Go on', { conversationId: id })).status).toBe(404);
    }
    await seun.delete(`/ai/conversations/${id}`).expect(204);
    expect(await t.prisma.aiMessage.count({ where: { conversationId: id } })).toBe(0);
  });
});

describe('suggestions', () => {
  const two = () => ({ projectId: project.id, tasks: [{ title: 'Draw the first sketch' }, { title: 'Ask three customers', type: 'STORY' }] });
  const suggest = async (who: Caller, name: string, input: object) => {
    claude.state.turns = [{ calls: [{ name, input }] }, { text: 'Have a look.' }];
    const { id } = await ask(who, 'Plan it');
    const { body } = await who.get(`/ai/conversations/${id}`);
    return { id, message: body.messages.at(-1), proposal: body.messages.at(-1).proposals[0] };
  };

  it('change nothing until the person accepts, who may leave some out', async () => {
    const before = await t.prisma.task.count();
    const { id, message, proposal } = await suggest(seun, 'suggest_tasks', two());
    expect(message).toMatchObject({ text: 'Have a look.', steps: ['Writing a suggestion'] });
    expect(proposal).toMatchObject({ kind: 'TASKS', state: 'WAITING', made: [] });
    expect(await t.prisma.task.count()).toBe(before);

    await chidi.post(`/ai/proposals/${proposal.id}/accept`, {}).expect(404);
    const { body } = await seun.post(`/ai/proposals/${proposal.id}/accept`, { leaveOut: [1] }).expect(200);
    expect(body).toMatchObject({ state: 'DONE', made: [{ label: expect.stringContaining('Draw the first sketch') }] });
    expect(await t.prisma.task.count()).toBe(before + 1);
    // Under their own name, like any other.
    expect(await t.prisma.task.findFirstOrThrow({ where: { title: 'Draw the first sketch' } })).toMatchObject({ creatorId: t.userId('seun') });
    await seun.post(`/ai/proposals/${proposal.id}/accept`, {}).expect(409);

    claude.state.turns = [{ text: 'Good.' }];
    await ask(seun, 'Thanks', { conversationId: id });
    expect(JSON.stringify(claude.state.asked.at(-1).messages.at(-1))).toContain('They accepted your suggestion');
  });

  it('are made once when accepted twice at the same moment', async () => {
    const { proposal } = await suggest(seun, 'suggest_note', { title: 'Once only', text: 'Hello' });
    const answers = await Promise.all([1, 2, 3].map(() => seun.post(`/ai/proposals/${proposal.id}/accept`, {})));
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409]);
    expect(await t.prisma.note.count({ where: { title: 'Once only' } })).toBe(1);
  });

  it('are refused where the person could not do it either', async () => {
    const { proposal } = await suggest(bola, 'suggest_tasks', two());
    expect(proposal).toBeUndefined();
    const { proposal: late } = await suggest(seun, 'suggest_tasks', two());
    await t.prisma.projectMember.update({ where: { projectId_userId: { projectId: project.id, userId: t.userId('seun') } }, data: { role: 'VIEWER' } });
    const refused = await seun.post(`/ai/proposals/${late.id}/accept`, {});
    expect(refused.status).toBeGreaterThanOrEqual(400);
    await t.prisma.projectMember.update({ where: { projectId_userId: { projectId: project.id, userId: t.userId('seun') } }, data: { role: 'MEMBER' } });
    // Nothing was lost: it can be tried again.
    await seun.post(`/ai/proposals/${late.id}/accept`, {}).expect(200);
  });

  it('give out tasks only for someone who manages the project', async () => {
    const input = { projectId: project.id, tasks: [{ title: 'Give this to me', assigneeIds: [t.userId('seun')] }] };
    expect((await suggest(seun, 'suggest_tasks', input)).proposal).toBeUndefined();
    expect(results(claude.state.asked.at(-1))[0]).toMatchObject({ error: true, text: expect.stringContaining('without assigneeIds') });
    expect((await suggest(chidi, 'suggest_tasks', input)).proposal).toMatchObject({ state: 'WAITING' });
  });

  it('can be turned down', async () => {
    const { proposal } = await suggest(seun, 'suggest_risk', { projectId: project.id, title: 'The bank is late', effect: 'No payments', response: 'Call them', likelihood: 'HIGH', impact: 'HIGH' });
    expect((await seun.post(`/ai/proposals/${proposal.id}/decline`).expect(200)).body.state).toBe('DECLINED');
    await seun.post(`/ai/proposals/${proposal.id}/accept`, {}).expect(409);
  });
});

describe('who decides about it', () => {
  it('administrators of the whole group, and it is written down', async () => {
    await chidi.get('/ai/settings').expect(403);
    await chidi.patch('/ai/settings', { enabled: false }).expect(403);
    const { body } = await admin.get('/ai/settings').expect(200);
    expect(body).toMatchObject({ state: 'READY', model: 'claude-opus-5-6' });
    expect(body.questions).toBeGreaterThan(0);
    expect(body.outputTokens).toBeGreaterThan(0);
    expect(await t.prisma.auditLog.count({ where: { action: 'ai.settings_changed' } })).toBe(1);
  });

  it('stops at the most questions for a day, and when it is turned off', async () => {
    await admin.patch('/ai/settings', { dailyQuestions: 1 }).expect(200);
    const grace = await t.as('grace');
    expect((await ask(grace, 'One')).status).toBe(200);
    expect((await grace.get('/ai/status')).body).toMatchObject({ state: 'READY', left: 0 });
    expect(await ask(grace, 'Two')).toMatchObject({ status: 429, code: 'DAILY_LIMIT' });
    await admin.patch('/ai/settings', { enabled: false }).expect(200);
    const asked = claude.state.asked.length;
    expect(await ask(grace, 'Three')).toMatchObject({ status: 503, code: 'AI_NOT_READY' });
    expect(claude.state.asked).toHaveLength(asked);
  });
});
