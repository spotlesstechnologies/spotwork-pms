import { Module } from '@nestjs/common';
import { DeliveryService } from './delivery.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { PushService } from './push.service.js';
import { RemindersService } from './reminders.service.js';

/** NotifierService is in CoreModule, since every module has something to tell. */
@Module({ controllers: [NotificationsController], providers: [NotificationsService, DeliveryService, PushService, RemindersService] })
export class NotificationsModule {}
