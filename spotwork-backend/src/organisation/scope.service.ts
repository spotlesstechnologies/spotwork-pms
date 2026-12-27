import { Injectable } from '@nestjs/common';
import type { Scope } from '../access/access-context.js';
import { badRequest } from '../common/errors.js';
import type { Tx } from '../prisma/prisma.service.js';

export interface PlaceInput {
  organisationId: string;
  departmentId?: string | null;
  teamId?: string | null;
}

/** Turns ids from a request into a verified place in the hierarchy. */
@Injectable()
export class ScopeService {
  async resolve(tx: Tx, place: PlaceInput): Promise<Scope> {
    const { organisationId, departmentId = null, teamId = null } = place;
    const invalid = () =>
      badRequest('INVALID_PLACE', 'That organisation, department and team do not belong together or are archived.');

    if (teamId && !departmentId) throw invalid();
    const organisation = await tx.organisation.findFirst({ where: { id: organisationId, archivedAt: null } });
    if (!organisation) throw invalid();
    if (departmentId && !(await tx.department.findFirst({ where: { id: departmentId, organisationId, archivedAt: null } }))) {
      throw invalid();
    }
    if (teamId && departmentId && !(await tx.team.findFirst({ where: { id: teamId, departmentId, archivedAt: null } }))) {
      throw invalid();
    }
    return { organisationId, organisationPath: organisation.path, departmentId, teamId };
  }

  /** A department head or team lead must work in the organisation. */
  async assertWorksIn(tx: Tx, userId: string, organisationId: string) {
    const member = await tx.membership.findFirst({
      where: { userId, organisationId, user: { status: { in: ['ACTIVE', 'INVITED'] } } },
    });
    if (!member) throw badRequest('NOT_A_MEMBER', 'That person does not work in this organisation.');
  }
}
