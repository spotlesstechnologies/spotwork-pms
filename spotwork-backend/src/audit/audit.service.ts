import { Injectable } from '@nestjs/common';
import { requestContext } from '../common/request-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

export interface AuditEntry {
  action: string;
  resourceType: string;
  resourceId?: string;
  organisationId?: string | null;
  /** Never put passwords, tokens or secrets here. */
  metadata?: Prisma.InputJsonObject;
  /** For events before sign-in completes, when the request has no principal. */
  actor?: { id: string; email: string };
}

@Injectable()
export class AuditService {
  /** Pass the transaction making the change, so neither exists without the other. */
  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    const ctx = requestContext();
    await tx.auditLog.create({
      data: {
        actorId: entry.actor?.id ?? ctx.actorId ?? null,
        actorEmail: entry.actor?.email ?? ctx.actorEmail ?? null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        organisationId: entry.organisationId ?? null,
        metadata: { ...entry.metadata, ...(ctx.viaKey ? { viaKey: ctx.viaKey } : {}), ...(ctx.automation ? { automation: ctx.automation.name } : {}) },
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
    });
  }
}
