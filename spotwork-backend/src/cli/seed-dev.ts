import { loadEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { syncCatalog } from './catalog-sync.js';
import { applyDemoSignIns, DEMO_PASSWORD, DEV_PASSWORD, devEmails, seedDevelopmentData } from './dev-data.js';
import { seedChat } from './dev-chat.js';
import { seedDetails } from './dev-details.js';
import { seedGoals } from './dev-goals.js';
import { seedKnowledge } from './dev-knowledge.js';
import { seedObjectives } from './dev-objectives.js';
import { seedPlanning } from './dev-planning.js';
import { seedRequests } from './dev-requests.js';
import { seedSprints } from './dev-sprints.js';
import { seedWorkforce } from './dev-workforce.js';
import { addProjectsToExisting } from './dev-projects.js';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('Development data must never be loaded in production.');
const prisma = new PrismaService(env);
await syncCatalog(prisma);
if (await prisma.user.count()) {
  const added = await addProjectsToExisting(prisma, devEmails);
  console.log(added ? 'Added fictional projects to the existing development data.' : 'Accounts already exist, so development data was not loaded.');
  if (await seedPlanning(prisma, devEmails)) console.log('Added fictional milestones, labels and daily reports.');
  if (await seedSprints(prisma)) console.log('Added fictional sprints.');
  if (await seedDetails(prisma, devEmails)) console.log('Added fictional checklists, risks and budgets.');
  if (await seedGoals(prisma)) console.log('Added fictional epics, releases, a repeating task and a template.');
  if (await seedChat(prisma, devEmails)) console.log('Added fictional channels and conversations.');
  if (await seedRequests(prisma, devEmails)) console.log('Added sample kinds of request.');
  if (await seedWorkforce(prisma)) console.log('Added sample kinds of leave, holidays and hours of work.');
  if (await seedObjectives(prisma, devEmails)) console.log('Added sample goals and KPIs.');
  if (await seedKnowledge(prisma, devEmails)) console.log('Added a sample handbook, notes and a whiteboard.');
} else {
  const { people } = await seedDevelopmentData(prisma);
  console.log(`Loaded fictional development data: ${people} people. Every password is "${DEV_PASSWORD}".`);
}
if (process.argv.includes('--demo-sign-ins')) {
  const renamed = await applyDemoSignIns(prisma);
  if (renamed.length) console.log(`Password "${DEMO_PASSWORD}" now signs in: ${renamed.join(', ')}`);
}
await prisma.$disconnect();
