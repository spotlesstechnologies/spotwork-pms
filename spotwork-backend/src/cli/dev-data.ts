import { randomUUID } from 'node:crypto';
import type { PrismaClient, UserStatus, WorkMode } from '../generated/prisma/client.js';
import { PasswordService } from '../identity/password.service.js';
import { nextStaffNumber } from '../people/employees.service.js';
import { seedChat } from './dev-chat.js';
import { seedDetails } from './dev-details.js';
import { seedGoals } from './dev-goals.js';
import { seedKnowledge } from './dev-knowledge.js';
import { seedObjectives } from './dev-objectives.js';
import { seedPlanning } from './dev-planning.js';
import { seedRequests } from './dev-requests.js';
import { seedSprints } from './dev-sprints.js';
import { seedWorkforce } from './dev-workforce.js';
import { seedProjects } from './dev-projects.js';

/**
 * DEVELOPMENT SEED DATA. The organisations are real; every person is fictional
 * and uses the reserved .example domain, which can never receive mail.
 */
export const DEV_PASSWORD = 'violet-harbour-lantern-42';

const ORGANISATIONS = [
  { slug: 'spotless', name: 'Spotless Technologies Ltd', type: 'PARENT', colour: '#0f5c6e' },
  { slug: 'spoteat', name: 'SpotEat', type: 'SUBSIDIARY', colour: '#d1495b' },
  { slug: 'spotride', name: 'SpotRide', type: 'SUBSIDIARY', colour: '#3a7d44' },
  { slug: 'spot-os', name: 'Spot OS', type: 'BRAND', colour: '#6b4fa1' },
  { slug: 'spotcloud', name: 'SpotCloud', type: 'BRAND', colour: '#2f6db5' },
] as const;

/** organisation > department > teams */
const STRUCTURE: Record<string, Record<string, string[]>> = {
  spotless: { 'Executive Office': [], Operations: ['Service Delivery'], 'Human Resources': [], Marketing: ['Brand', 'Social'] },
  spoteat: { Engineering: ['Platform', 'Mobile'], 'Restaurant Success': [] },
  spotride: { Engineering: ['Dispatch'], 'Driver Operations': [] },
  'spot-os': { Product: ['Design'] },
  spotcloud: { Infrastructure: ['Reliability'] },
};

interface Person {
  name: [first: string, last: string];
  title: string;
  role: string;
  at: [organisation: string, department?: string, team?: string];
  /** Where the role applies. Defaults to the organisation. */
  scope?: 'tree' | 'department' | 'team';
  manager?: string;
  leads?: 'department' | 'team';
  also?: [organisation: string, department?: string, team?: string];
  status?: UserStatus;
  workMode?: WorkMode;
}

const PEOPLE: Person[] = [
  { name: ['Adaeze', 'Obi'], title: 'Chief Executive Officer', role: 'ceo', at: ['spotless', 'Executive Office'], scope: 'tree', leads: 'department' },
  { name: ['Tunde', 'Bakare'], title: 'Platform Administrator', role: 'super_admin', at: ['spotless', 'Operations'], scope: 'tree', manager: 'adaeze' },
  { name: ['Ngozi', 'Eze'], title: 'Head of Operations', role: 'head_of_operations', at: ['spotless', 'Operations'], scope: 'tree', manager: 'adaeze', leads: 'department' },
  { name: ['Halima', 'Sani'], title: 'Human Resources Manager', role: 'hr_manager', at: ['spotless', 'Human Resources'], scope: 'tree', manager: 'adaeze', leads: 'department' },
  { name: ['Folake', 'Adeyemi'], title: 'Marketing Officer', role: 'marketing_officer', at: ['spotless', 'Marketing', 'Brand'], manager: 'adaeze', workMode: 'HYBRID' },
  { name: ['Ibrahim', 'Musa'], title: 'Social Media Manager', role: 'social_media_manager', at: ['spotless', 'Marketing', 'Social'], manager: 'folake', workMode: 'REMOTE' },
  { name: ['Chidi', 'Okafor'], title: 'Head of Engineering, SpotEat', role: 'department_head', at: ['spoteat', 'Engineering'], scope: 'department', manager: 'ngozi', leads: 'department' },
  { name: ['Amara', 'Nwosu'], title: 'Platform Team Lead', role: 'team_lead', at: ['spoteat', 'Engineering', 'Platform'], scope: 'team', manager: 'chidi', leads: 'team' },
  { name: ['Seun', 'Alabi'], title: 'Backend Engineer', role: 'software_developer', at: ['spoteat', 'Engineering', 'Platform'], manager: 'amara', workMode: 'REMOTE', also: ['spotcloud', 'Infrastructure', 'Reliability'] },
  { name: ['Zainab', 'Yusuf'], title: 'QA Engineer', role: 'qa_engineer', at: ['spoteat', 'Engineering', 'Mobile'], manager: 'chidi', workMode: 'HYBRID' },
  { name: ['Kelechi', 'Umeh'], title: 'Restaurant Partnerships Associate', role: 'employee', at: ['spoteat', 'Restaurant Success'], manager: 'ngozi' },
  { name: ['Bola', 'Ajayi'], title: 'Dispatch Project Manager', role: 'project_manager', at: ['spotride', 'Engineering', 'Dispatch'], manager: 'ngozi', leads: 'team' },
  { name: ['Emeka', 'Duru'], title: 'Driver Support Officer', role: 'employee', at: ['spotride', 'Driver Operations'], manager: 'bola' },
  { name: ['Yetunde', 'Cole'], title: 'Product Designer', role: 'product_designer', at: ['spot-os', 'Product', 'Design'], manager: 'ngozi', workMode: 'REMOTE' },
  { name: ['Musa', 'Garba'], title: 'Reliability Engineer', role: 'software_developer', at: ['spotcloud', 'Infrastructure', 'Reliability'], manager: 'ngozi', workMode: 'HYBRID' },
  { name: ['Grace', 'Etim'], title: 'Contract Android Developer', role: 'contractor', at: ['spoteat', 'Engineering', 'Mobile'], scope: 'team', manager: 'chidi', workMode: 'REMOTE' },
  { name: ['Dayo', 'Ogun'], title: 'Support Trainee', role: 'employee', at: ['spotride', 'Driver Operations'], manager: 'bola', status: 'SUSPENDED' },
];

export const devEmail = (firstName: string) => `${firstName.toLowerCase()}@spotwork.example`;

/** Easy-to-remember sign-ins for trying the app by hand. Automated tests do not use them. */
export const DEMO_PASSWORD = 'Testing123!';
const DEMO_SIGN_INS: Record<string, string> = { adaeze: 'ceo@spotwork.com', tunde: 'admin@spotwork.com', kelechi: 'employee@spotwork.com' };

/** Every address a fictional person may be signed in with. */
export const devEmails = (name: string) => [devEmail(name), ...(DEMO_SIGN_INS[name] ? [DEMO_SIGN_INS[name]] : [])];

/** Renames the seeded accounts once; later runs find nothing to rename, so changes made in the app are kept. */
export async function applyDemoSignIns(prisma: PrismaClient) {
  const passwords = new PasswordService();
  const renamed: string[] = [];
  for (const [name, email] of Object.entries(DEMO_SIGN_INS)) {
    const { count } = await prisma.user.updateMany({
      where: { email: devEmail(name) },
      data: { email, passwordHash: await passwords.hash(DEMO_PASSWORD), failedLoginCount: 0, lockedUntil: null },
    });
    if (count) renamed.push(email);
  }
  return renamed;
}

export async function seedDevelopmentData(prisma: PrismaClient) {
  // One hash for everyone keeps seeding quick. Real accounts are always salted individually.
  const passwordHash = await new PasswordService().hash(DEV_PASSWORD);
  const rootId = randomUUID();
  const organisations = new Map<string, string>();
  const departments = new Map<string, string>();
  const teams = new Map<string, string>();
  const users = new Map<string, string>();
  const locate = ([org, department, team]: [string, string?, string?]) => ({
    organisationId: organisations.get(org)!,
    departmentId: department ? departments.get(`${org}/${department}`)! : null,
    teamId: team ? teams.get(`${org}/${department}/${team}`)! : null,
  });

  await prisma.$transaction(
    async (tx) => {
      for (const org of ORGANISATIONS) {
        const isRoot = org.type === 'PARENT';
        const id = isRoot ? rootId : randomUUID();
        organisations.set(org.slug, id);
        await tx.organisation.create({
          data: { ...org, id, parentId: isRoot ? null : rootId, path: isRoot ? `/${id}/` : `/${rootId}/${id}/` },
        });
        for (const [name, teamNames] of Object.entries(STRUCTURE[org.slug] ?? {})) {
          const department = await tx.department.create({ data: { organisationId: id, name } });
          departments.set(`${org.slug}/${name}`, department.id);
          for (const teamName of teamNames) {
            const team = await tx.team.create({
              data: { organisationId: id, departmentId: department.id, name: teamName },
            });
            teams.set(`${org.slug}/${name}/${teamName}`, team.id);
          }
        }
      }

      const roles = new Map((await tx.role.findMany({ where: { isSystem: true } })).map((r) => [r.key, r.id]));
      for (const [index, p] of PEOPLE.entries()) {
        const [firstName, lastName] = p.name;
        const at = locate(p.at);
        const user = await tx.user.create({
          data: {
            email: devEmail(firstName),
            passwordHash,
            status: p.status ?? 'ACTIVE',
            createdAt: new Date(Date.UTC(2022, index * 3, 1)),
            profile: {
              create: {
                staffNumber: await nextStaffNumber(tx),
                firstName,
                lastName,
                jobTitle: p.title,
                workMode: p.workMode,
                employmentType: p.role === 'contractor' ? 'CONTRACT' : 'FULL_TIME',
                startDate: new Date(Date.UTC(2022, index * 3, 1)),
                managerId: p.manager ? users.get(p.manager) : null,
              },
            },
            memberships: { create: [{ ...at, isPrimary: true }, ...(p.also ? [locate(p.also)] : [])] },
            roleAssignments: {
              create: {
                roleId: roles.get(p.role)!,
                organisationId: at.organisationId,
                departmentId: p.scope === 'department' || p.scope === 'team' ? at.departmentId : null,
                teamId: p.scope === 'team' ? at.teamId : null,
                includeDescendants: p.scope === 'tree',
              },
            },
          },
        });
        users.set(firstName.toLowerCase(), user.id);
        if (p.leads === 'department') {
          await tx.department.update({ where: { id: at.departmentId! }, data: { headId: user.id } });
        }
        if (p.leads === 'team') await tx.team.update({ where: { id: at.teamId! }, data: { leadId: user.id } });
      }
    },
    { timeout: 60_000 },
  );
  const projects = await seedProjects(prisma, { organisations, departments, users });
  await seedPlanning(prisma, devEmails);
  await seedSprints(prisma);
  await seedDetails(prisma, devEmails);
  await seedGoals(prisma);
  await seedChat(prisma, devEmails);
  await seedRequests(prisma, devEmails);
  await seedWorkforce(prisma);
  await seedObjectives(prisma, devEmails);
  await seedKnowledge(prisma, devEmails);
  return { people: PEOPLE.length, organisations, departments, teams, users, projects };
}
