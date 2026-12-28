import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { placesOf } from '../chat/channel-access.js';
import { addDays, endOf, startOf, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { blockedTask, openTask, overdueTask } from '../projects/workflow.js';
import { workplaces } from '../requests/requests.service.js';
import { agreedLeave } from '../workforce/work-days.js';
import { looksAfter } from './goal-access.js';
import { KpisService } from './kpis.service.js';
import { ObjectivesService } from './objectives.service.js';
import type {
  AcknowledgeDto,
  DevelopmentItemDto,
  FeedbackDto,
  FeedbackPageDto,
  FeedbackQuery,
  GiveFeedbackDto,
  LookedAfterPageDto,
  PeriodDto,
  PersonPerformanceDto,
  ReviewDto,
  ReviewPageDto,
  ReviewSummaryDto,
  SaveDevelopmentItemDto,
  StartReviewDto,
  UpdateDevelopmentItemDto,
  WorkFactsDto,
  WriteReviewDto,
  WriteSelfDto,
} from './people.dto.js';
import { mean } from './progress.js';

const LONGEST = 2 * 366;
const reviewInclude = { person: personRefSelect, reviewer: personRefSelect } satisfies Prisma.PerformanceReviewInclude;
type Review = Prisma.PerformanceReviewGetPayload<{ include: typeof reviewInclude }>;

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly objectives: ObjectivesService,
    private readonly kpis: KpisService,
  ) {}

  async list(me: Principal, { search, page, pageSize }: PageQuery): Promise<LookedAfterPageDto> {
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.UserWhereInput = {
      AND: [
        looksAfter(me),
        { status: 'ACTIVE', profile: { employmentType: { not: 'GUEST' } } },
        ...words.map((contains) => ({ profile: { OR: [{ firstName: { contains, mode: 'insensitive' as const } }, { lastName: { contains, mode: 'insensitive' as const } }] } })),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: { ...personRefSelect.select, reviewsAbout: { orderBy: { endDate: 'desc' }, select: { id: true, endDate: true, state: true } } },
        orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    const items = await Promise.all(
      rows.map(async (u) => {
        const goals = await this.objectives.ofPerson(me, u.id);
        return {
          person: toPersonRef(u)!,
          openGoals: goals.length,
          progress: goals.length ? mean(goals.map((g) => g.progress)) : null,
          lastReviewEnd: u.reviewsAbout.find((r) => r.state !== 'OPEN')?.endDate ?? null,
          openReviewId: u.reviewsAbout.find((r) => r.state === 'OPEN')?.id ?? null,
        };
      }),
    );
    return { items, total, page, pageSize };
  }

  async person(me: Principal, personId: string, period: PeriodDto): Promise<PersonPerformanceDto> {
    const [from, to] = range(period.from, period.to);
    const u = await this.prisma.user.findFirst({ where: { AND: [{ id: personId }, { OR: [{ id: me.userId }, looksAfter(me)] }] }, select: { id: true, profile: true } });
    if (!u?.profile) throw notFound('That person');
    const isManager = u.profile.managerId === me.userId;
    const [facts, objectives, kpis, development, reviews] = await Promise.all([
      this.facts(this.prisma, personId, from, to),
      this.objectives.ofPerson(me, personId),
      this.kpis.list(me, { view: personId === me.userId ? 'MINE' : 'PEOPLE', personId, page: 1, pageSize: 100 }),
      this.prisma.developmentItem.findMany({ where: { personId }, orderBy: [{ doneAt: { sort: 'desc', nulls: 'first' } }, { dueDate: 'asc' }, { id: 'asc' }], take: 100 }),
      this.prisma.performanceReview.findMany({ where: { personId }, include: reviewInclude, orderBy: { endDate: 'desc' }, take: 50 }),
    ]);
    return {
      person: { id: u.id, firstName: u.profile.firstName, lastName: u.profile.lastName, jobTitle: u.profile.jobTitle },
      facts,
      objectives,
      kpis: kpis.items,
      development: development.map(toItem),
      reviews: reviews.flatMap(toSummary),
      isManager,
      canPlan: isManager || personId === me.userId,
    };
  }

  // ---- development plans: written by the person and their manager

  async addItem(me: Principal, personId: string, { dueDate, ...dto }: SaveDevelopmentItemDto): Promise<DevelopmentItemDto> {
    await this.assertPlans(this.prisma, me, personId);
    return toItem(await this.prisma.developmentItem.create({ data: { ...dto, personId, createdById: me.userId, dueDate: dueDate ? new Date(dueDate) : null } }));
  }

  async updateItem(me: Principal, id: string, { dueDate, done, ...dto }: UpdateDevelopmentItemDto): Promise<DevelopmentItemDto> {
    const item = await this.item(me, id);
    return toItem(
      await this.prisma.developmentItem.update({
        where: { id },
        data: { ...dto, ...(dueDate === undefined ? {} : { dueDate: dueDate ? new Date(dueDate) : null }), ...(done === undefined ? {} : { doneAt: done ? (item.doneAt ?? new Date()) : null }) },
      }),
    );
  }

  async removeItem(me: Principal, id: string): Promise<void> {
    await this.item(me, id);
    await this.prisma.developmentItem.delete({ where: { id } });
  }

  private async item(me: Principal, id: string) {
    const item = await this.prisma.developmentItem.findUnique({ where: { id } });
    if (!item || !(await this.plans(this.prisma, me, item.personId))) throw notFound('That');
    return item;
  }
  private async plans(tx: Tx, me: Principal, personId: string): Promise<boolean> {
    return personId === me.userId || (await tx.employeeProfile.count({ where: { userId: personId, managerId: me.userId } })) > 0;
  }
  private async assertPlans(tx: Tx, me: Principal, personId: string) {
    if (!(await this.plans(tx, me, personId))) throw forbidden('Only someone and their line manager write a development plan.');
  }

  // ---- feedback

  async feedback(me: Principal, { view, page, pageSize }: FeedbackQuery): Promise<FeedbackPageDto> {
    const where: Prisma.FeedbackWhereInput = {
      THANKS: { public: true, OR: [{ toId: me.userId }, { fromId: me.userId }, { to: await this.near(me) }] },
      RECEIVED: { toId: me.userId },
      GIVEN: { fromId: me.userId },
    }[view];
    const [rows, total] = await Promise.all([
      this.prisma.feedback.findMany({ where, include: { from: personRefSelect, to: personRefSelect }, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.feedback.count({ where }),
    ]);
    return { items: rows.flatMap((f) => toFeedback(me, f)), total, page, pageSize };
  }

  async give(me: Principal, dto: GiveFeedbackDto): Promise<FeedbackDto> {
    if (dto.toId === me.userId) throw badRequest('INVALID_PERSON', 'Choose someone else.');
    return this.prisma.$transaction(async (tx) => {
      if (!(await tx.user.count({ where: { AND: [{ id: dto.toId, status: 'ACTIVE' }, await this.near(me)] } }))) throw badRequest('PERSON_UNAVAILABLE', 'That person has no active account.');
      const f = await tx.feedback.create({ data: { ...dto, fromId: me.userId }, include: { from: personRefSelect, to: personRefSelect } });
      // Says who, never what: this can reach a phone that others see.
      await this.notifier.tell(tx, [dto.toId], { topic: 'GOALS', by: me.userId, title: (who) => (dto.public ? `${who} thanked you` : `${who} gave you feedback`), link: '/goals?view=feedback' });
      return toFeedback(me, f)[0]!;
    });
  }

  async removeFeedback(me: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.feedback.deleteMany({ where: { id, fromId: me.userId } });
    if (!count) throw notFound('That');
  }

  /** Whom the caller may write to, and read thanks about. Contractors see no further than their directory and their own line. */
  private async near(me: Principal): Promise<Prisma.UserWhereInput> {
    const { isStaff } = await placesOf(this.prisma, me.userId);
    return {
      OR: [
        me.access.userWhere('employee.read'),
        { profile: { managerId: me.userId } },
        { directReports: { some: { userId: me.userId } } },
        ...(isStaff ? [{ memberships: { some: { organisationId: { in: await this.colleagues(me) } } } }] : []),
      ],
    };
  }

  /** The organisations of the caller, and everything beneath the companies they work for. */
  private async colleagues(me: Principal): Promise<string[]> {
    const ids = await workplaces(this.prisma, me.userId);
    const own = await this.prisma.membership.findMany({ where: { userId: me.userId }, select: { organisation: { select: { path: true } } } });
    const beneath = await this.prisma.organisation.findMany({ where: { OR: own.map((m) => ({ path: { startsWith: m.organisation.path } })) }, select: { id: true } });
    return [...new Set([...ids, ...beneath.map((o) => o.id)])];
  }

  // ---- reviews: started and written by the line manager

  async reviews(me: Principal, { page, pageSize }: PageQuery): Promise<ReviewPageDto> {
    const where = this.readable(me);
    const [rows, total] = await Promise.all([
      this.prisma.performanceReview.findMany({ where, include: reviewInclude, orderBy: [{ state: 'asc' }, { endDate: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.performanceReview.count({ where }),
    ]);
    return { items: rows.flatMap(toSummary), total, page, pageSize };
  }

  async review(me: Principal, id: string): Promise<ReviewDto> {
    const r = await this.findReview(this.prisma, me, id);
    const [isPerson, isReviewer] = [r.personId === me.userId, r.reviewerId === me.userId];
    const open = r.state === 'OPEN';
    // While it is being written, each keeps their part to themselves.
    const written = isReviewer || !open;
    return {
      ...toSummary(r)[0]!,
      selfText: isPerson || r.selfSentAt ? r.selfText : null,
      selfSentAt: r.selfSentAt,
      quality: written ? r.quality : null,
      context: written ? r.context : null,
      strengths: written ? r.strengths : null,
      growth: written ? r.growth : null,
      summary: written ? r.summary : null,
      facts: r.facts ? (r.facts as unknown as WorkFactsDto) : await this.facts(this.prisma, r.personId, r.startDate, r.endDate),
      reply: r.reply,
      acknowledgedAt: r.acknowledgedAt,
      canWriteSelf: isPerson && open && !r.selfSentAt,
      canWrite: isReviewer && open,
      canAcknowledge: isPerson && r.state === 'SHARED',
    };
  }

  async start(me: Principal, { personId, startDate, endDate }: StartReviewDto): Promise<ReviewDto> {
    const [start, end] = range(startDate, endDate);
    if (end > today()) throw badRequest('INVALID_DATES', 'A review looks back, so it cannot end after today.');
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${personId}::uuid FOR UPDATE`;
      if (!(await tx.user.count({ where: { id: personId, status: 'ACTIVE', profile: { managerId: me.userId } } }))) throw forbidden('A review is written by the line manager.');
      if (await tx.performanceReview.count({ where: { personId, state: 'OPEN' } })) throw conflict('ALREADY_OPEN', 'A review of this person is already being written.');
      const r = await tx.performanceReview.create({ data: { personId, reviewerId: me.userId, startDate: start, endDate: end }, include: reviewInclude });
      await this.record(tx, r, 'review.started');
      await this.notifier.tell(tx, [personId], { topic: 'GOALS', by: me.userId, title: (who) => `${who} started a review with you`, detail: 'Write how you see it yourself.', link: link(r.id) });
      return r.id;
    });
    return this.review(me, id);
  }

  async writeSelf(me: Principal, id: string, { text, send }: WriteSelfDto): Promise<ReviewDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lockReview(tx, me, id);
      if (r.personId !== me.userId) throw forbidden();
      if (r.selfSentAt) throw conflict('ALREADY_SENT', 'You have sent this already.');
      if (send && !text) throw badRequest('EMPTY', 'Write something first.');
      await tx.performanceReview.update({ where: { id }, data: { selfText: text, selfSentAt: send ? new Date() : null } });
      if (send) await this.notifier.tell(tx, [r.reviewerId], { topic: 'GOALS', by: me.userId, title: (who) => `${who} wrote their part of the review`, link: link(id) });
    });
    return this.review(me, id);
  }

  async write(me: Principal, id: string, dto: WriteReviewDto): Promise<ReviewDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lockReview(tx, me, id);
      if (r.reviewerId !== me.userId) throw forbidden();
      await tx.performanceReview.update({ where: { id }, data: dto });
    });
    return this.review(me, id);
  }

  /** Shows it to the person. From then on it stays as it was written, with the figures of that day. */
  async share(me: Principal, id: string): Promise<ReviewDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lockReview(tx, me, id);
      if (r.reviewerId !== me.userId) throw forbidden();
      if (!r.quality || !r.context) throw badRequest('INCOMPLETE', 'Write about the quality of the work, and about how hard it was and what stood in the way, before sharing.');
      const facts = await this.facts(tx, r.personId, r.startDate, r.endDate);
      await tx.performanceReview.update({ where: { id }, data: { state: 'SHARED', sharedAt: new Date(), facts: JSON.parse(JSON.stringify(facts)) as Prisma.InputJsonObject } });
      await this.record(tx, r, 'review.shared');
      await this.notifier.tell(tx, [r.personId], { topic: 'GOALS', by: me.userId, title: (who) => `${who} shared your review`, link: link(id) });
    });
    return this.review(me, id);
  }

  /** Says that it was read, not that everything in it is agreed. */
  async acknowledge(me: Principal, id: string, { reply = '' }: AcknowledgeDto): Promise<ReviewDto> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "PerformanceReview" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const r = await this.findReview(tx, me, id);
      if (r.personId !== me.userId) throw forbidden();
      if (r.state !== 'SHARED') throw conflict('NOT_SHARED', r.state === 'OPEN' ? 'It has not been shared with you yet.' : 'You have confirmed this already.');
      await tx.performanceReview.update({ where: { id }, data: { state: 'ACKNOWLEDGED', acknowledgedAt: new Date(), reply } });
      await this.record(tx, r, 'review.acknowledged');
      await this.notifier.tell(tx, [r.reviewerId], { topic: 'GOALS', by: me.userId, title: (who) => `${who} read their review`, link: link(id) });
    });
    return this.review(me, id);
  }

  async cancel(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lockReview(tx, me, id);
      if (r.reviewerId !== me.userId) throw forbidden();
      await tx.performanceReview.delete({ where: { id } });
      await this.record(tx, r, 'review.cancelled');
    });
  }

  private readable(me: Principal): Prisma.PerformanceReviewWhereInput {
    // Whoever wrote one may have moved on, and then no longer reads it unless a role lets them.
    return { OR: [{ personId: me.userId }, { reviewerId: me.userId, person: { profile: { managerId: me.userId } } }, { reviewerId: me.userId, state: 'OPEN' }, { person: looksAfter(me) }] };
  }
  private async findReview(tx: Tx, me: Principal, id: string): Promise<Review> {
    const r = await tx.performanceReview.findFirst({ where: { AND: [{ id }, this.readable(me)] }, include: reviewInclude });
    if (!r) throw notFound('That review');
    return r;
  }
  private async lockReview(tx: Tx, me: Principal, id: string): Promise<Review> {
    await tx.$queryRaw`SELECT 1 FROM "PerformanceReview" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const r = await this.findReview(tx, me, id);
    if (r.state !== 'OPEN') throw conflict('ALREADY_SHARED', 'This review was shared, so it can no longer change.');
    return r;
  }

  /** Counts all their work, wherever it was. Whoever reads this sees numbers, not the tasks. */
  private async facts(tx: Tx, personId: string, from: Date, to: Date): Promise<WorkFactsDto> {
    const mine: Prisma.TaskWhereInput = { assignees: { some: { userId: personId } }, project: { archivedAt: null } };
    const [finished, openTasks, overdueTasks, blockedTasks, reportedBlockers, leave] = await Promise.all([
      tx.task.findMany({ where: { ...mine, status: { category: 'DONE' }, completedAt: { gte: startOf(from), lt: endOf(to) } }, select: { priority: true, points: true, dueDate: true, completedAt: true } }),
      tx.task.count({ where: { AND: [mine, openTask] } }),
      tx.task.count({ where: { AND: [mine, overdueTask()] } }),
      tx.task.count({ where: { AND: [mine, blockedTask] } }),
      tx.dailyReport.count({ where: { userId: personId, date: { gte: from, lte: to }, blockers: { not: '' } } }),
      tx.leave.aggregate({ where: { AND: [{ userId: personId, startDate: { gte: from } }, agreedLeave(from, to)] }, _sum: { days: true } }),
    ]);
    const dated = finished.filter((t) => t.dueDate);
    return {
      from,
      to,
      finishedTasks: finished.length,
      importantTasks: finished.filter((t) => t.priority === 'HIGH' || t.priority === 'URGENT').length,
      points: finished.reduce((sum, t) => sum + (t.points ?? 0), 0),
      withDueDate: dated.length,
      onTime: dated.filter((t) => t.completedAt! < endOf(t.dueDate!)).length,
      openTasks,
      overdueTasks,
      blockedTasks,
      reportedBlockers,
      leaveDays: leave._sum.days?.toNumber() ?? 0,
    };
  }

  private async record(tx: Tx, r: Review, action: string) {
    await this.audit.record(tx, { action, resourceType: 'review', resourceId: r.id, metadata: { personId: r.personId, from: iso(r.startDate), to: iso(r.endDate) } });
  }
}

const link = (id: string) => `/goals/reviews/${id}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
function range(from: string, to: string): [Date, Date] {
  const [start, end] = [new Date(from), new Date(to)];
  if (end < start || end > addDays(start, LONGEST)) throw badRequest('INVALID_DATES', 'Choose up to two years, with the last day after the first.');
  return [start, end];
}
const toItem = (i: { id: string; title: string; detail: string; dueDate: Date | null; doneAt: Date | null }): DevelopmentItemDto => ({ id: i.id, title: i.title, detail: i.detail, dueDate: i.dueDate, doneAt: i.doneAt });
const toSummary = (r: Review): ReviewSummaryDto[] => {
  const [person, reviewer] = [toPersonRef(r.person), toPersonRef(r.reviewer)];
  return person && reviewer ? [{ id: r.id, person, reviewer, startDate: r.startDate, endDate: r.endDate, state: r.state, sharedAt: r.sharedAt }] : [];
};
const toFeedback = (me: Principal, f: Prisma.FeedbackGetPayload<{ include: { from: typeof personRefSelect; to: typeof personRefSelect } }>): FeedbackDto[] => {
  const to = toPersonRef(f.to);
  return to ? [{ id: f.id, from: toPersonRef(f.from), to, body: f.body, public: f.public, createdAt: f.createdAt, canDelete: f.fromId === me.userId }] : [];
};
