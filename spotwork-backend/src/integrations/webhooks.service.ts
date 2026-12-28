import { Inject, Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { type CursorQuery, cursorArgs, cursorPage } from '../common/pagination.dto.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma, Webhook } from '../generated/prisma/client.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { refuseUrl } from './safe-post.js';
import { sharedSecret } from './secrets.js';
import type { CreateWebhookDto, UpdateWebhookDto, WebhookDeliveryPageDto, WebhookDto, WebhookEvent, WebhookListDto, WebhookSecretDto } from './webhooks.dto.js';

const PERMISSION = 'integration.manage';
const MOST = 50;

const include = {
  organisation: { select: { name: true, path: true } },
  project: { select: { name: true } },
  deliveries: { where: { state: 'DELIVERED' }, orderBy: { id: 'desc' }, take: 1, select: { doneAt: true } },
} satisfies Prisma.WebhookInclude;
type Row = Prisma.WebhookGetPayload<{ include: typeof include }>;

/** A webhook carries records out of SpotWork, so only administrators of a whole company set one up. */
@Injectable()
export class WebhooksService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
  ) {}

  async list(me: Principal): Promise<WebhookListDto> {
    const rows = await this.prisma.webhook.findMany({ where: { organisation: me.access.organisationWhere(PERMISSION) }, include, orderBy: { name: 'asc' } });
    return { items: rows.map(toWebhook), total: rows.length };
  }

  async create(me: Principal, { organisationId, projectId, url, ...dto }: CreateWebhookDto): Promise<WebhookDto> {
    this.check(url);
    const row = await this.prisma.$transaction(async (tx) => {
      const place = await this.scope.resolve(tx, { organisationId });
      if (!me.access.can(PERMISSION, place)) throw forbidden();
      if (projectId && !(await tx.project.count({ where: { id: projectId, organisationId, archivedAt: null } }))) throw badRequest('INVALID_PLACE', 'That project does not belong to this company.');
      if ((await tx.webhook.count({ where: { organisationId } })) >= MOST) throw conflict('TOO_MANY_WEBHOOKS', `A company can have ${MOST} webhooks.`);
      const w = await tx.webhook.create({ data: { ...dto, url, organisationId, projectId, createdById: me.userId }, include });
      await this.record(tx, w, 'webhook.created', { host: new URL(url).host, events: dto.events });
      return w;
    });
    return toWebhook(row);
  }

  async update(me: Principal, id: string, dto: UpdateWebhookDto): Promise<WebhookDto> {
    if (dto.url) this.check(dto.url);
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, me, id);
      // Whoever receives at a new address must not be able to sign as the old one, nor the other way round.
      const moved = dto.url !== undefined && dto.url !== before.url;
      const w = await tx.webhook.update({ where: { id }, data: { ...dto, ...(dto.enabled ? { failures: 0 } : {}), ...(moved ? { secretVersion: { increment: 1 } } : {}) }, include });
      await this.record(tx, w, 'webhook.updated', { fields: Object.keys(dto), host: new URL(w.url).host });
      return w;
    });
    return toWebhook(row);
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const w = await this.find(tx, me, id);
      await tx.webhook.delete({ where: { id } });
      await this.record(tx, w, 'webhook.deleted');
    });
  }

  /** For whoever sets up the other side. Each look is recorded. */
  async secret(me: Principal, id: string, renew: boolean): Promise<WebhookSecretDto> {
    return this.prisma.$transaction(async (tx) => {
      const found = await this.find(tx, me, id);
      const w = renew ? await tx.webhook.update({ where: { id }, data: { secretVersion: { increment: 1 } } }) : found;
      await this.record(tx, w, renew ? 'webhook.secret_renewed' : 'webhook.secret_viewed');
      return { secret: sharedSecret(this.env.JWT_SECRET, 'webhook', id, w.secretVersion) };
    });
  }

  async deliveries(me: Principal, id: string, q: CursorQuery): Promise<WebhookDeliveryPageDto> {
    await this.find(this.prisma, me, id);
    const page = cursorPage(await this.prisma.webhookDelivery.findMany({ where: { webhookId: id }, ...cursorArgs(q) }), q.limit);
    return { nextCursor: page.nextCursor, items: page.items.map((d) => ({ id: d.id, event: d.event, state: d.state, tries: d.tries, status: d.status, error: d.error, createdAt: d.createdAt, nextAt: d.state === 'WAITING' ? d.nextAt : null })) };
  }

  /** Sends something harmless, to see whether it arrives. */
  async test(me: Principal, id: string): Promise<void> {
    await this.find(this.prisma, me, id);
    await this.prisma.webhookDelivery.create({ data: { webhookId: id, event: 'test', body: { event: 'test', message: 'SpotWork can reach this address.' } } });
  }

  async again(me: Principal, id: string, deliveryId: string): Promise<void> {
    await this.find(this.prisma, me, id);
    const { count } = await this.prisma.webhookDelivery.updateMany({ where: { id: deliveryId, webhookId: id, state: 'FAILED' }, data: { state: 'WAITING', tries: 0, nextAt: new Date(), doneAt: null } });
    if (!count) throw conflict('NOT_FAILED', 'Only a delivery that failed can be sent again.');
  }

  private check(url: string) {
    const refused = refuseUrl(url);
    if (refused) throw badRequest('INVALID_ADDRESS', refused);
  }
  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const w = await tx.webhook.findFirst({ where: { id, organisation: me.access.organisationWhere(PERMISSION) }, include });
    if (!w) throw notFound('That webhook');
    return w;
  }
  /** The whole address stays out: many services put a secret in it. */
  private async record(tx: Tx, w: Webhook, action: string, more: Prisma.InputJsonObject = {}) {
    await this.audit.record(tx, { action, resourceType: 'webhook', resourceId: w.id, organisationId: w.organisationId, metadata: { name: w.name, ...more } });
  }
}

const toWebhook = (w: Row): WebhookDto => ({
  id: w.id,
  name: w.name,
  url: w.url,
  organisationId: w.organisationId,
  organisationName: w.organisation.name,
  projectId: w.projectId,
  projectName: w.project?.name ?? null,
  events: w.events as WebhookEvent[],
  enabled: w.enabled,
  failures: w.failures,
  lastDeliveredAt: w.deliveries[0]?.doneAt ?? null,
});
