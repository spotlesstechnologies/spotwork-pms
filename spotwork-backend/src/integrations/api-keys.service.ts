import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { KEY_START } from './key-access.js';
import type { ApiKeyDto, ApiKeyListDto, CreateApiKeyDto, NewApiKeyDto } from './personal.dto.js';

const PERMISSION = 'integration.manage';
const MOST = 20;
const include = { user: personRefSelect } satisfies Prisma.ApiKeyInclude;

/** A key works as the person who made it, and stops with them. Administrators see that it exists and can end it, never its value. */
@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, view: 'mine' | 'all'): Promise<ApiKeyListDto> {
    if (view === 'all' && !me.access.hasAnywhere(PERMISSION)) throw forbidden();
    const rows = await this.prisma.apiKey.findMany({ where: { revokedAt: null, expiresAt: { gt: new Date() }, user: view === 'all' ? me.access.userWhere(PERMISSION) : { id: me.userId } }, include, orderBy: { id: 'desc' }, take: 500 });
    return { items: rows.map(toKey), total: rows.length };
  }

  async create(me: Principal, { name, readOnly, days }: CreateApiKeyDto): Promise<NewApiKeyDto> {
    const key = `${KEY_START}${randomToken(32)}`;
    const row = await this.prisma.$transaction(async (tx) => {
      if ((await tx.apiKey.count({ where: { userId: me.userId, revokedAt: null, expiresAt: { gt: new Date() } } })) >= MOST) throw conflict('TOO_MANY_KEYS', `You can have ${MOST} keys. End one first.`);
      const k = await tx.apiKey.create({ data: { userId: me.userId, createdById: me.userId, name, readOnly, start: key.slice(0, 9), hash: sha256(key), expiresAt: new Date(Date.now() + days * 86_400_000) }, include });
      await this.audit.record(tx, { action: 'api_key.created', resourceType: 'api_key', resourceId: k.id, metadata: { name, readOnly, days } });
      // So that nobody else can make one unnoticed.
      await this.notifier.tell(tx, [me.userId], { topic: 'SECURITY', title: `A key for programs was made for your account: ${name}`, detail: 'If it was not you, end the key in your account and change your password.', link: '/settings' });
      return k;
    });
    return { ...toKey(row), key };
  }

  async revoke(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const k = await tx.apiKey.findFirst({ where: { id, revokedAt: null, OR: [{ userId: me.userId }, { user: me.access.userWhere(PERMISSION) }] } });
      if (!k) throw notFound('That key');
      await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, { action: 'api_key.revoked', resourceType: 'api_key', resourceId: id, metadata: { name: k.name, ownerId: k.userId } });
    });
  }
}

const toKey = (k: Prisma.ApiKeyGetPayload<{ include: typeof include }>): ApiKeyDto => ({ id: k.id, name: k.name, start: k.start, readOnly: k.readOnly, owner: toPersonRef(k.user), createdAt: k.createdAt, expiresAt: k.expiresAt, lastUsedAt: k.lastUsedAt });
