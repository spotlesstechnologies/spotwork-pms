import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { writeFile } from 'node:fs/promises';
import { AppModule } from '../app.module.js';
import { buildOpenApi, setupApp } from '../app.setup.js';

// Needs valid environment variables but never connects to the database.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: false });
setupApp(app);
await writeFile('openapi.json', `${JSON.stringify(buildOpenApi(app), null, 2)}\n`);
await app.close();
console.log('Wrote openapi.json');
