import { HttpException, Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { ChannelsService } from '../chat/channels.service.js';
import { MessagesService } from '../chat/messages.service.js';
import { addDays, today } from '../common/company-day.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import { EventsService } from '../events/events.service.js';
import type { AiMessage, AiProposal, AiRole, Prisma } from '../generated/prisma/client.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { NotesService } from '../notes/notes.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { RisksService } from '../projects/risks.service.js';
import { TasksService } from '../projects/tasks.service.js';
import { UpdatesService } from '../projects/updates.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { AiClient, type Answer, FULL_AT, type SentMessage, VERSION } from './ai-client.js';
import { runTool, type Sources, TOOLS } from './ai-tools.js';
import type { AiConversationDto, AiConversationListDto, AiLine, AiMessageDto, AiProposalDto, AiSettingsDto, AiStatusDto, AskAiDto, UpdateAiSettingsDto } from './ai.dto.js';
import { carryOut, type Made, type Proposal } from './proposals.js';

/** Rounds of looking things up for one question. */
const MOST_ROUNDS = 12;
/** Conversations nobody has touched for this long are deleted. */
const KEEP_DAYS = 90;
/** Longer than any answer. Then the server that was writing it is taken to have stopped. */
const LEASE = 10 * 60_000;
const ACCEPT_LEASE = 2 * 60_000;

type Emit = (line: AiLine) => void;
type Block = { type: string; text?: string; name?: string };
const blocks = (m: { content: Prisma.JsonValue }) => m.content as unknown as Block[];

@Injectable()
export class AiService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('AI');
  private readonly from: Sources;
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly client: AiClient,
    projects: ProjectsService,
    tasks: TasksService,
    risks: RisksService,
    updates: UpdatesService,
    events: EventsService,
    reports: ReportsService,
    knowledge: KnowledgeService,
    notes: NotesService,
    channels: ChannelsService,
    messages: MessagesService,
  ) {
    this.from = { projects, tasks, risks, updates, events, reports, knowledge, notes, channels, messages };
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tidy().catch((e: unknown) => this.logger.error(e)), 3_600_000).unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async tidy(): Promise<void> {
    await this.prisma.aiConversation.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } });
  }

  // ---- whether it can be asked

  private async settings() {
    return (await this.prisma.aiSettings.findUnique({ where: { id: 1 } })) ?? { enabled: false, dailyQuestions: 40 };
  }
  private stateOf(enabled: boolean) {
    return !this.client.hasKey ? ('NO_KEY' as const) : enabled ? ('READY' as const) : ('OFF' as const);
  }

  async status(me: Principal): Promise<AiStatusDto> {
    const [{ enabled, dailyQuestions }, used] = await Promise.all([this.settings(), this.prisma.aiUsage.findUnique({ where: { userId_day: { userId: me.userId, day: today() } } })]);
    return { state: this.stateOf(enabled), daily: dailyQuestions, left: Math.max(0, dailyQuestions - (used?.questions ?? 0)) };
  }

  async adminSettings(me: Principal): Promise<AiSettingsDto> {
    this.mayManage(me);
    const [{ enabled, dailyQuestions }, sum, people] = await Promise.all([
      this.settings(),
      this.prisma.aiUsage.aggregate({ where: { day: { gt: addDays(today(), -30) } }, _sum: { questions: true, inputTokens: true, outputTokens: true } }),
      this.prisma.aiUsage.groupBy({ by: ['userId'], where: { day: { gt: addDays(today(), -30) } } }),
    ]);
    return { state: this.stateOf(enabled), enabled, dailyQuestions, model: this.client.model, questions: sum._sum.questions ?? 0, people: people.length, inputTokens: sum._sum.inputTokens ?? 0, outputTokens: sum._sum.outputTokens ?? 0 };
  }

  async updateSettings(me: Principal, dto: UpdateAiSettingsDto): Promise<AiSettingsDto> {
    this.mayManage(me);
    if (dto.enabled && !this.client.hasKey) throw badRequest('NO_KEY', 'Put a key for Anthropic in ANTHROPIC_API_KEY on the server first.');
    await this.prisma.$transaction(async (tx) => {
      await tx.aiSettings.upsert({ where: { id: 1 }, create: { id: 1, ...dto }, update: dto });
      await this.audit.record(tx, { action: 'ai.settings_changed', resourceType: 'ai_settings', metadata: { ...dto } });
    });
    return this.adminSettings(me);
  }

  /** One setting for the whole group, so only for those who hold the permission everywhere. */
  private mayManage(me: Principal) {
    if (!me.access.isCompanyWide('integration.manage')) throw forbidden();
  }

  // ---- conversations: each belongs to one person, and no role opens those of others

  async conversations(me: Principal): Promise<AiConversationListDto> {
    const items = await this.prisma.aiConversation.findMany({ where: { ownerId: me.userId }, select: { id: true, title: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 100 });
    return { items, total: items.length };
  }

  async conversation(me: Principal, id: string): Promise<AiConversationDto> {
    const c = await this.prisma.aiConversation.findFirst({
      where: { id, ownerId: me.userId },
      include: { messages: { orderBy: { position: 'asc' } }, proposals: { orderBy: { id: 'asc' } } },
    });
    if (!c) throw notFound('That conversation');
    return { id: c.id, title: c.title, updatedAt: c.updatedAt, messages: toMessages(c.messages, c.proposals) };
  }

  async rename(me: Principal, id: string, title: string): Promise<AiConversationDto> {
    const { count } = await this.prisma.aiConversation.updateMany({ where: { id, ownerId: me.userId }, data: { title } });
    if (!count) throw notFound('That conversation');
    return this.conversation(me, id);
  }

  async remove(me: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.aiConversation.deleteMany({ where: { id, ownerId: me.userId } });
    if (!count) throw notFound('That conversation');
  }

  // ---- asking

  /** Everything that can refuse a question does so here, before the answer begins. */
  async begin(me: Principal, { conversationId, text, about }: AskAiDto): Promise<{ id: string; turn: number }> {
    const { enabled, dailyQuestions } = await this.settings();
    const state = this.stateOf(enabled);
    if (state !== 'READY') throw new AppError(503, 'AI_NOT_READY', state === 'OFF' ? 'SpotWork AI is turned off.' : 'SpotWork AI is not set up.');
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const busyUntil = new Date(now.getTime() + LEASE);
      const c = conversationId
        ? await tx.aiConversation.findFirst({ where: { id: conversationId, ownerId: me.userId }, include: { messages: { orderBy: { position: 'desc' }, take: 1, select: { position: true } } } })
        : { ...(await tx.aiConversation.create({ data: { ownerId: me.userId, title: text.replace(/\s+/g, ' ').slice(0, 80) } })), messages: [] };
      if (!c) throw notFound('That conversation');
      if (c.size > FULL_AT) throw conflict('CONVERSATION_FULL', 'This conversation has become very long. Start a new one.');
      const { count } = await tx.aiConversation.updateMany({ where: { id: c.id, OR: [{ busyUntil: null }, { busyUntil: { lt: now } }] }, data: { busyUntil, updatedAt: now } });
      if (!count) throw conflict('STILL_ANSWERING', 'Wait until the last answer is finished.');

      const day = today();
      const used = await tx.aiUsage.upsert({ where: { userId_day: { userId: me.userId, day } }, create: { userId: me.userId, day, questions: 1 }, update: { questions: { increment: 1 } } });
      if (used.questions > dailyQuestions) throw new AppError(429, 'DAILY_LIMIT', `You have asked ${dailyQuestions} questions today, which is the most for one day.`);

      // What changed since goes into this message. Earlier ones are never touched, or the kept reasoning would no longer be valid.
      const decided = await tx.aiProposal.findMany({ where: { conversationId: c.id, state: { in: ['DONE', 'DECLINED'] }, told: false } });
      await tx.aiProposal.updateMany({ where: { id: { in: decided.map((p) => p.id) } }, data: { told: true } });
      const person = await tx.employeeProfile.findUnique({ where: { userId: me.userId }, select: { firstName: true, lastName: true, jobTitle: true } });
      const context = [
        `Today is ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(day)}.`,
        person ? `The person asking is ${person.firstName} ${person.lastName}, ${person.jobTitle}.` : '',
        about ? `They are looking at this ${about.kind.toLowerCase()}: ${about.id}` : '',
        ...decided.map((p) => (p.state === 'DONE' ? `They accepted your suggestion. Made: ${madeOf(p).map((m) => m.label).join('; ')}` : `They turned down your suggestion of ${p.kind.toLowerCase()}.`)),
      ];
      const turn = (c.messages[0]?.position ?? 0) + 1;
      await tx.aiMessage.create({
        data: { conversationId: c.id, position: turn, role: 'PERSON', version: VERSION, content: [{ type: 'text', text: `<context>\n${context.filter(Boolean).join('\n')}\n</context>` }, { type: 'text', text }] },
      });
      return { id: c.id, turn };
    });
  }

  /** Writes the answer, looking things up as often as needed. Whatever happens, the conversation can go on afterwards. */
  async answer(me: Principal, { id, turn }: { id: string; turn: number }, emit: Emit, signal: AbortSignal): Promise<void> {
    let position = turn;
    const add = (tx: Pick<PrismaService, 'aiMessage'>, role: AiRole, content: unknown) => tx.aiMessage.create({ data: { conversationId: id, position: ++position, role, version: VERSION, content: content as Prisma.InputJsonValue } });
    const say = async (text: string) => void (await add(this.prisma, 'NOTICE', [{ type: 'text', text }]));
    let wrote = false;
    try {
      emit({ type: 'start', conversationId: id });
      const messages = toHistory(await this.prisma.aiMessage.findMany({ where: { conversationId: id }, orderBy: { position: 'asc' } }));
      for (let round = 1; ; round++) {
        let fresh = true;
        const reply = await this.client.answer(
          messages,
          (text) => {
            // What it wrote before and after looking something up are separate paragraphs.
            if (fresh && wrote) emit({ type: 'text', text: '\n\n' });
            fresh = false;
            wrote = true;
            emit({ type: 'text', text });
          },
          signal,
        );
        await this.count(me, id, reply);

        if (reply.stop_reason === 'refusal') return await this.stop(emit, say, 'AI_DECLINED', 'SpotWork AI cannot help with that. Try to ask it in another way.');
        const calls = reply.content.filter((b) => b.type === 'tool_use');
        if (reply.stop_reason !== 'tool_use') {
          // A call that was cut off is never carried out, and cannot stay in the conversation without an answer.
          if (!calls.length && reply.content.some((b) => b.type === 'text' && b.text)) await add(this.prisma, 'ASSISTANT', reply.content);
          if (reply.stop_reason !== 'end_turn') return await this.stop(emit, say, 'AI_CUT_OFF', 'The answer was cut off. Ask for a smaller part of it.');
          emit({ type: 'done' });
          return;
        }

        for (const label of new Set(calls.map((c) => TOOLS.find((t) => t.name === c.name)?.doing))) if (label) emit({ type: 'step', label });
        const results = await Promise.all(calls.map((c) => this.call(me, id, turn, c)));
        // Both or neither: a call without its result would make the conversation unusable.
        await this.prisma.$transaction(async (tx) => {
          await add(tx, 'ASSISTANT', reply.content);
          await add(tx, 'TOOLS', results);
        });
        messages.push({ role: 'assistant', content: reply.content }, { role: 'user', content: results });
        if (round === MOST_ROUNDS) return await this.stop(emit, say, 'AI_TOO_MUCH', 'This took too many steps. Ask about a smaller part.');
      }
    } catch (error) {
      if (signal.aborted) return void (await say('This answer was stopped.'));
      const known = error instanceof AppError;
      if (!known) this.logger.error(error);
      await this.stop(emit, say, known ? error.code : 'INTERNAL_ERROR', known ? error.message : 'Something went wrong on our side.');
    } finally {
      await this.prisma.aiConversation.updateMany({ where: { id }, data: { busyUntil: null } });
    }
  }

  private async stop(emit: Emit, say: (text: string) => Promise<void>, code: string, message: string): Promise<void> {
    await say(message);
    emit({ type: 'error', code, message });
  }

  private async count(me: Principal, id: string, { usage }: Answer) {
    const input = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
    const day = today();
    await this.prisma.aiUsage.upsert({
      where: { userId_day: { userId: me.userId, day } },
      create: { userId: me.userId, day, questions: 1, inputTokens: input, outputTokens: usage.output_tokens },
      update: { inputTokens: { increment: input }, outputTokens: { increment: usage.output_tokens } },
    });
    await this.prisma.aiConversation.updateMany({ where: { id }, data: { size: input + usage.output_tokens, busyUntil: new Date(Date.now() + LEASE) } });
  }

  private async call(me: Principal, conversationId: string, turn: number, c: { id: string; name: string; input: unknown }) {
    const propose = async ({ kind, data }: Proposal) => (await this.prisma.aiProposal.create({ data: { conversationId, turn, kind, data } })).id;
    try {
      const result = await runTool({ me, from: this.from, propose }, c);
      return { type: 'tool_result' as const, tool_use_id: c.id, content: typeof result === 'string' ? result : JSON.stringify(result) };
    } catch (error) {
      if (!(error instanceof HttpException)) this.logger.error(error);
      return { type: 'tool_result' as const, tool_use_id: c.id, is_error: true, content: error instanceof HttpException ? error.message : 'That did not work.' };
    }
  }

  // ---- suggestions: only the person can turn one into something

  async accept(me: Principal, id: string, leaveOut: number[] = []): Promise<AiProposalDto> {
    const p = await this.own(me, id);
    const { count } = await this.prisma.aiProposal.updateMany({
      where: { id, OR: [{ state: 'WAITING' }, { state: 'WORKING', decidedAt: { lt: new Date(Date.now() - ACCEPT_LEASE) } }] },
      data: { state: 'WORKING', decidedAt: new Date() },
    });
    if (!count) throw conflict('ALREADY_DECIDED', 'This suggestion was already decided.');
    const made = { ...(p.made as unknown as Record<string, Made>) };
    const keep = async (state: 'WORKING' | 'DONE' | 'WAITING') => this.prisma.aiProposal.update({ where: { id }, data: { state, made: made as unknown as Prisma.InputJsonObject } });
    try {
      await carryOut({ me, from: this.from }, { kind: p.kind, data: p.data } as unknown as Proposal, leaveOut, made, async (key, m) => {
        made[key] = m;
        await keep('WORKING');
      });
      return toProposal(await keep('DONE'));
    } catch (error) {
      // What was already made stays noted, so that trying again makes only the rest.
      await keep('WAITING');
      throw error;
    }
  }

  async decline(me: Principal, id: string): Promise<AiProposalDto> {
    await this.own(me, id);
    const { count } = await this.prisma.aiProposal.updateMany({ where: { id, state: 'WAITING' }, data: { state: 'DECLINED', decidedAt: new Date() } });
    if (!count) throw conflict('ALREADY_DECIDED', 'This suggestion was already decided.');
    return toProposal(await this.own(me, id));
  }

  private async own(me: Principal, id: string): Promise<AiProposal> {
    const p = await this.prisma.aiProposal.findFirst({ where: { id, conversation: { ownerId: me.userId } } });
    if (!p) throw notFound('That suggestion');
    return p;
  }
}

/** Exactly as it was sent and received, apart from reasoning that went with older instructions. */
function toHistory(rows: AiMessage[]): SentMessage[] {
  return rows
    .filter((m) => m.role !== 'NOTICE')
    .map(
      (m) =>
        ({
      role: m.role === 'ASSISTANT' ? ('assistant' as const) : ('user' as const),
      content: (m.role === 'ASSISTANT' && m.version !== VERSION ? blocks(m).filter((b) => !/thinking$/.test(b.type)) : blocks(m)),
        }) as unknown as SentMessage,
    );
}

const madeOf = (p: AiProposal): Made[] => Object.values(p.made as unknown as Record<string, Made>);
const toProposal = (p: AiProposal): AiProposalDto => ({ id: p.id, kind: p.kind, state: p.state === 'WORKING' ? 'WAITING' : p.state, data: p.data as object, made: madeOf(p) });

/** One question and one answer, however many rounds it took. */
function toMessages(rows: AiMessage[], proposals: AiProposal[]): AiMessageDto[] {
  const list: AiMessageDto[] = [];
  let turn = 0;
  const answer = (m: AiMessage) => {
    const last = list.at(-1);
    if (last?.author === 'ASSISTANT') return last;
    const next: AiMessageDto = { id: m.id, author: 'ASSISTANT', text: '', steps: [], proposals: proposals.filter((p) => p.turn === turn).map(toProposal), createdAt: m.createdAt };
    list.push(next);
    return next;
  };
  for (const m of rows) {
    if (m.role === 'PERSON') {
      turn = m.position;
      // The first block is what SpotWork added.
      list.push({ id: m.id, author: 'PERSON', text: blocks(m)[1]?.text ?? '', steps: [], proposals: [], createdAt: m.createdAt });
    } else if (m.role === 'NOTICE') {
      list.push({ id: m.id, author: 'NOTICE', text: blocks(m)[0]?.text ?? '', steps: [], proposals: [], createdAt: m.createdAt });
    } else if (m.role === 'ASSISTANT') {
      const to = answer(m);
      const said = blocks(m).filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('');
      to.text = [to.text, said].filter(Boolean).join('\n\n');
      for (const b of blocks(m)) {
        const label = b.type === 'tool_use' && TOOLS.find((t) => t.name === b.name)?.doing;
        if (label && !to.steps.includes(label)) to.steps.push(label);
      }
    }
  }
  return list;
}
