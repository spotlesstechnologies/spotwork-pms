import { loadEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { syncCatalog } from './catalog-sync.js';

const prisma = new PrismaService(loadEnv());
const result = await syncCatalog(prisma);
console.log(`Synchronised ${result.permissions} permissions and ${result.roles} system roles.`);
await prisma.$disconnect();
