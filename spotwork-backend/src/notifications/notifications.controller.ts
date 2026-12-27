import { Body, Controller, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import {
  MarkNotificationsDto,
  NotificationChoicesDto,
  NotificationPageDto,
  NotificationQuery,
  PushDeviceDto,
  RemovePushDeviceDto,
  SetNotificationChoiceDto,
} from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

/** Everything here is the caller's own. */
@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: NotificationQuery): Promise<NotificationPageDto> {
    return this.notifications.list(me, query);
  }

  @Post('read') @HttpCode(204)
  async markRead(@Me() me: Principal, @Body() dto: MarkNotificationsDto): Promise<void> {
    await this.notifications.markRead(me, dto);
  }

  @Get('choices')
  choices(@Me() me: Principal): Promise<NotificationChoicesDto> {
    return this.notifications.choices(me);
  }

  @Patch('choices')
  choose(@Me() me: Principal, @Body() dto: SetNotificationChoiceDto): Promise<NotificationChoicesDto> {
    return this.notifications.choose(me, dto);
  }

  /** Shows notifications in this browser, for as long as it stays signed in. */
  @Post('devices') @HttpCode(204)
  async addDevice(@Me() me: Principal, @Body() dto: PushDeviceDto): Promise<void> {
    await this.notifications.addDevice(me, dto);
  }

  @Post('devices/remove') @HttpCode(204)
  async removeDevice(@Me() me: Principal, @Body() dto: RemovePushDeviceDto): Promise<void> {
    await this.notifications.removeDevice(me, dto.endpoint);
  }
}
