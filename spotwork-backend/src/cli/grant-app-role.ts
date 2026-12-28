import { loadEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { grantAppRole } from './app-role.js';

// DATABASE_URL is the owner's, as for migrations.
const { APP_DB_USER = 'spotwork_app', APP_DB_PASSWORD = '' } = process.env;
if (APP_DB_PASSWORD.length < 20) throw new Error('Set APP_DB_PASSWORD, of at least 20 characters.');
const prisma = new PrismaService(loadEnv());
await grantAppRole(prisma, APP_DB_USER, APP_DB_PASSWORD);
await prisma.$disconnect();
console.log(`${APP_DB_USER} can read and write, but not change tables or the audit log.`);
