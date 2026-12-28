import { Module } from '@nestjs/common';
import { AutomationsModule } from '../automations/automations.module.js';
import { EventsModule } from '../events/events.module.js';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { ApiKeysService } from './api-keys.service.js';
import { CalendarFeedService } from './calendar-feed.service.js';
import { CodeService } from './code.service.js';
import { ApiKeysController, CalendarFeedController, CodeController, WebhooksController } from './integrations.controller.js';
import { safePost } from './safe-post.js';
import { WebhooksService } from './webhooks.service.js';
import { SENDER, WorkEventsService } from './work-events.service.js';

@Module({
  imports: [AutomationsModule, EventsModule, OrganisationModule],
  controllers: [WebhooksController, ApiKeysController, CalendarFeedController, CodeController],
  providers: [ApiKeysService, CalendarFeedService, CodeService, WebhooksService, WorkEventsService, { provide: SENDER, useValue: safePost }],
})
export class IntegrationsModule {}
