import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { LoggerModule } from 'nestjs-pino';
import { AuthGuard } from './access/auth.guard.js';
import { CallsModule } from './calls/calls.module.js';
import { ChatModule } from './chat/chat.module.js';
import { ErrorFilter } from './common/errors.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { ENV, type Env } from './config/env.js';
import { CoreModule } from './core.module.js';
import { EventsModule } from './events/events.module.js';
import { FilesModule } from './files/files.module.js';
import { HomeModule } from './home/home.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrganisationModule } from './organisation/organisation.module.js';
import { PeopleModule } from './people/people.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { SecurityModule } from './security/security.module.js';
import { EquipmentModule } from './equipment/equipment.module.js';
import { HrCasesModule } from './hr-cases/hr-cases.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';
import { StaffChecklistsModule } from './staff-checklists/staff-checklists.module.js';
import { SystemModule } from './system/system.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { PerformanceModule } from './performance/performance.module.js';
import { AiModule } from './ai/ai.module.js';
import { AutomationsModule } from './automations/automations.module.js';
import { KnowledgeModule } from './knowledge/knowledge.module.js';
import { LibraryModule } from './library/library.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { NotesModule } from './notes/notes.module.js';
import { WhiteboardsModule } from './whiteboards/whiteboards.module.js';
import { FormsModule } from './forms/forms.module.js';
import { WorkforceModule } from './workforce/workforce.module.js';

@Module({
  imports: [
    CoreModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          genReqId: () => randomUUID(),
          redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
          // The address of a calendar is a secret in itself.
          serializers: { req: (req: { url?: string }) => ({ ...req, url: req.url?.replace(/(\/integrations\/calendar\/)[^/?]+/i, '$1[hidden]') }) },
          autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health') ?? false },
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => [{ ttl: 60_000, limit: env.RATE_LIMIT_DEFAULT }],
    }),
    CallsModule,
    EventsModule,
    FilesModule,
    HomeModule,
    IdentityModule,
    OrganisationModule,
    PeopleModule,
    ProjectsModule,
    ReportsModule,
    RequestsModule,
    WorkforceModule,
    StaffChecklistsModule,
    EquipmentModule,
    ShiftsModule,
    HrCasesModule,
    FormsModule,
    AnalyticsModule,
    PerformanceModule,
    KnowledgeModule,
    LibraryModule,
    NotesModule,
    WhiteboardsModule,
    AiModule,
    AutomationsModule,
    IntegrationsModule,
    ChatModule,
    NotificationsModule,
    SecurityModule,
    InsightsModule,
    SystemModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ErrorFilter },
    // Order matters: limit before doing any database work.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
