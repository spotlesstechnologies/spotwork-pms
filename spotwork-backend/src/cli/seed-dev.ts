import { loadEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { syncCatalog } from './catalog-sync.js';
import { applyDemoSignIns, DEMO_PASSWORD, DEV_PASSWORD, seedDevelopmentData } from './dev-data.js';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('Development data must never be loaded in production.');
const prisma = new PrismaService(env);
await syncCatalog(prisma);
if (await prisma.user.count()) {
  console.log('Accounts already exist, so development data was not loaded.');
} else {
  const { people } = await seedDevelopmentData(prisma);
  console.log(`Loaded fictional development data: ${people} people. Every password is "${DEV_PASSWORD}".`);
}
if (process.argv.includes('--demo-sign-ins')) {
  const renamed = await applyDemoSignIns(prisma);
  if (renamed.length) console.log(`Password "${DEMO_PASSWORD}" now signs in: ${renamed.join(', ')}`);
}
await prisma.$disconnect();
