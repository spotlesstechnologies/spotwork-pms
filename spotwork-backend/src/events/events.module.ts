import { Module } from '@nestjs/common';
import { EventRemindersService } from './event-reminders.service.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

@Module({ controllers: [EventsController], providers: [EventsService, EventRemindersService], exports: [EventsService] })
export class EventsModule {}
