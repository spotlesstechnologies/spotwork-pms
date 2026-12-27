import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AccessService } from './access/access.service.js';
import { TokenService } from './access/token.service.js';
import { AuditService } from './audit/audit.service.js';
import { ENV, loadEnv } from './config/env.js';
import { LiveService } from './live/live.service.js';
import { MailService } from './mail/mail.service.js';
import { PrismaService } from './prisma/prisma.service.js';

/** Infrastructure every domain module may use. */
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    PrismaService,
    AccessService,
    TokenService,
    AuditService,
    MailService,
    LiveService,
  ],
  exports: [ENV, PrismaService, AccessService, TokenService, AuditService, MailService, LiveService],
})
export class CoreModule {}
