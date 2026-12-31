import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest } from '../common/errors.js';
import { entriesFor, hiddenSince, ownCases } from '../hr-cases/hr-case-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { MyDataDto } from './my-data.dto.js';
import { PasswordService } from './password.service.js';

/**
 * What SpotWork keeps about someone and what they wrote, for themselves. What
 * others said to or about them is in it only where the screens show it to them
 * too. Files are named, not contained. Never passwords, keys or other secrets.
 */
@Injectable()
export class MyDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async make(me: Principal, password: string): Promise<MyDataDto> {
    const { userId } = me;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) throw badRequest('WRONG_PASSWORD', 'Your password is not correct.');
    const p = this.prisma;
    const hrHidden = await hiddenSince(p, userId);
    const mine = { where: { userId } };
    const named = { select: { name: true } };
    const event = { select: { title: true, startsAt: true, endsAt: true } };
    const task = { select: { number: true, title: true, project: { select: { key: true } } } };
    // One after another, so that one person's file does not hold up everyone else.
    const parts: [string, () => Promise<unknown[]>][] = [
      ['Account', () => Promise.resolve([{ email: user.email, status: user.status, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt, passwordChangedAt: user.passwordChangedAt }])],
      ['Profile', () => p.employeeProfile.findMany({ ...mine, omit: { userId: true, managerId: true, scheduleId: true } })],
      ['Places', () => p.membership.findMany({ ...mine, select: { isPrimary: true, createdAt: true, organisation: named, department: named, team: named } })],
      ['Roles', () => p.roleAssignment.findMany({ ...mine, select: { createdAt: true, expiresAt: true, role: named, organisation: named, department: named, team: named } })],
      ['Sessions', () => p.session.findMany({ ...mine, select: { client: true, ip: true, userAgent: true, createdAt: true, expiresAt: true, revokedAt: true } })],
      ['Attempts to sign in', () => p.loginAttempt.findMany({ ...mine, select: { client: true, succeeded: true, ip: true, userAgent: true, createdAt: true } })],
      ['Leave', () => p.leave.findMany({ ...mine, select: { startDate: true, endDate: true, halfDay: true, days: true, cancelledAt: true, type: named, request: { select: { status: true, details: true } } } })],
      ['Changes to leave allowance', () => p.leaveAdjustment.findMany({ ...mine, select: { year: true, days: true, reason: true, createdAt: true, type: named } })],
      ['Working hours', () => p.clockEntry.findMany({ ...mine, omit: { id: true, userId: true } })],
      ['Corrections of working hours', () => p.attendanceCorrection.findMany({ ...mine, select: { date: true, entries: true, before: true, appliedAt: true } })],
      ['Time on tasks', () => p.timeEntry.findMany({ ...mine, select: { date: true, minutes: true, note: true, task } })],
      ['Timesheets', () => p.timesheet.findMany({ ...mine, select: { weekStart: true, minutes: true } })],
      ['Daily reports', () => p.dailyReport.findMany({ ...mine, select: { date: true, status: true, summary: true, deliverables: true, blockers: true, plans: true, submittedAt: true, comments: { select: { body: true, createdAt: true } } } })],
      ['Requests', () => p.workRequest.findMany({ where: { requesterId: userId }, select: { number: true, title: true, details: true, amount: true, currency: true, status: true, submittedAt: true, decidedAt: true } })],
      ['Tasks given to me', () => p.task.findMany({ where: { assignees: { some: { userId } } }, select: { ...task.select, createdAt: true, completedAt: true } })],
      ['Comments on tasks', () => p.taskComment.findMany({ where: { authorId: userId }, select: { body: true, createdAt: true, task } })],
      ['Messages', () => p.message.findMany({ where: { authorId: userId, deletedAt: null }, orderBy: { id: 'asc' }, select: { body: true, createdAt: true, editedAt: true, channel: named } })],
      ['Comments on pages', () => p.wikiComment.findMany({ where: { authorId: userId }, select: { body: true, createdAt: true, page: { select: { id: true } } } })],
      ['Comments on whiteboards', () => p.whiteboardComment.findMany({ where: { authorId: userId }, select: { body: true, createdAt: true } })],
      ['Notes', () => p.note.findMany({ where: { ownerId: userId }, select: { title: true, text: true, createdAt: true, updatedAt: true, deletedAt: true } })],
      ['My own documents', () => p.document.findMany({ where: { ownerId: userId }, select: { name: true, version: true, createdAt: true, updatedAt: true, deletedAt: true } })],
      ['Versions of documents I added', () => p.documentVersion.findMany({ where: { createdById: userId }, select: { number: true, note: true, createdAt: true, file: { select: { name: true } } } })],
      ['Bookmarks', () => p.bookmark.findMany({ where: { ownerId: userId }, select: { title: true, url: true, createdAt: true } })],
      ['Events', () => p.eventInvitation.findMany({ ...mine, select: { reply: true, event } })],
      ['Answers to forms', () => p.formResponse.findMany({ ...mine, select: { submittedAt: true, answers: true, form: { select: { title: true } } } })],
      ['Checklists for joining and leaving', () => p.staffChecklist.findMany({ ...mine, select: { kind: true, day: true, createdAt: true, closedAt: true } })],
      ['Steps of such checklists given to me', () => p.staffStep.findMany({ where: { assigneeId: userId }, select: { title: true, dueDate: true, doneAt: true, note: true } })],
      ['Equipment', () => p.equipmentLoan.findMany({ ...mine, select: { givenOn: true, givenNote: true, confirmedAt: true, returnedOn: true, returnNote: true, equipment: { select: { tag: true, name: true, serial: true } } } })],
      ['Shifts', () => p.shift.findMany({ where: { userId, publishedAt: { not: null } }, select: { day: true, startMinute: true, endMinute: true, breakMinutes: true, name: true, note: true } })],
      ['Offers for open shifts', () => p.shiftOffer.findMany({ where: { userId }, select: { createdAt: true, shift: { select: { day: true, name: true } } } })],
      ['Swaps of shifts I asked for', () => p.shiftSwap.findMany({ where: { fromId: userId }, select: { state: true, note: true, reason: true, createdAt: true, shift: { select: { day: true, name: true } } } })],
      ['Swaps of shifts I was asked for', () => p.shiftSwap.findMany({ where: { toId: userId }, select: { state: true, createdAt: true, shift: { select: { day: true, name: true } } } })],
      ['Between me and HR', async () => p.hrCaseEntry.findMany({ where: { case: await ownCases(p, userId), ...entriesFor(userId) }, orderBy: { id: 'asc' }, select: { text: true, shared: true, createdAt: true, case: { select: { number: true } } } })],
      ['Goals', () => p.objective.findMany({ where: { personId: userId }, select: { title: true, why: true, startDate: true, endDate: true, outcome: true, closingNote: true } })],
      ['Feedback to me', () => p.feedback.findMany({ where: { toId: userId }, select: { body: true, public: true, createdAt: true } })],
      ['Feedback from me', () => p.feedback.findMany({ where: { fromId: userId }, select: { body: true, public: true, createdAt: true } })],
      ['Development', () => p.developmentItem.findMany({ where: { personId: userId }, select: { title: true, detail: true, dueDate: true, doneAt: true } })],
      // The manager's words only once they were shared.
      ['Reviews', async () => (await p.performanceReview.findMany({ where: { personId: userId } })).map((r) => ({ startDate: r.startDate, endDate: r.endDate, state: r.state, selfText: r.selfText, reply: r.reply, ...(r.sharedAt ? { quality: r.quality, context: r.context, strengths: r.strengths, growth: r.growth, summary: r.summary, sharedAt: r.sharedAt } : {}) }))],
      ['Conversations with SpotWork AI', () => p.aiConversation.findMany({ where: { ownerId: userId }, select: { title: true, createdAt: true, messages: { orderBy: { position: 'asc' }, select: { role: true, content: true, createdAt: true } } } })],
      ['Files I uploaded', () => p.storedFile.findMany({ where: { uploadedById: userId, ...(hrHidden ? { NOT: { hrEntry: { case: { aboutId: userId, createdAt: { lte: hrHidden } } } } } : {}) }, select: { name: true, size: true, mime: true, createdAt: true } })],
      ['Audit log of what I did', () => p.auditLog.findMany({ where: { actorId: userId }, orderBy: { id: 'asc' }, select: { action: true, resourceType: true, ip: true, createdAt: true } })],
    ];
    const sections: MyDataDto['sections'] = [];
    for (const [name, read] of parts) sections.push({ name, rows: (await read()) as object[] });
    await this.audit.record(this.prisma, { action: 'account.data_downloaded', resourceType: 'user', resourceId: userId });
    return { madeAt: new Date(), sections };
  }
}
