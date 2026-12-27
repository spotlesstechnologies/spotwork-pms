import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadEnv } from '../config/env.js';
import { InvitationService } from '../identity/invitation.service.js';
import { MailService } from '../mail/mail.service.js';
import { nextStaffNumber } from '../people/employees.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { syncCatalog } from './catalog-sync.js';

/**
 * First run of a new environment: creates the parent company and invites its
 * owner by email. Refuses to run once any account exists.
 */
const { values } = parseArgs({
  options: {
    company: { type: 'string' },
    slug: { type: 'string' },
    email: { type: 'string' },
    first: { type: 'string' },
    last: { type: 'string' },
  },
});
const { company, slug, email, first, last } = values;
if (!company || !slug || !email || !first || !last) {
  console.error('Usage: bootstrap:owner -- --company "Name" --slug name --email you@example.com --first A --last B');
  process.exit(1);
}

const env = loadEnv();
const prisma = new PrismaService(env);
const invitations = new InvitationService(new MailService(env), env);
await syncCatalog(prisma);

if (await prisma.user.count()) {
  console.error('This environment already has accounts. Nothing was changed.');
  process.exit(1);
}
const address = email.trim().toLowerCase();
const token = await prisma.$transaction(async (tx) => {
  const id = randomUUID();
  await tx.organisation.create({ data: { id, name: company, slug, type: 'PARENT', path: `/${id}/` } });
  const role = await tx.role.findFirstOrThrow({ where: { key: 'ceo', organisationId: null } });
  const user = await tx.user.create({
    data: {
      email: address,
      profile: {
        create: { firstName: first, lastName: last, jobTitle: 'Chief Executive Officer', staffNumber: await nextStaffNumber(tx) },
      },
      memberships: { create: { organisationId: id, isPrimary: true } },
      roleAssignments: { create: { roleId: role.id, organisationId: id, includeDescendants: true } },
    },
  });
  return invitations.issue(tx, user.id, 'INVITATION');
});
const sent = await invitations.sendInvitation(address, first, token);
console.log(sent ? `Invitation sent to ${address}.` : 'Account created, but the email failed. Check SMTP and use password reset.');
await prisma.$disconnect();
