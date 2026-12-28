import { Module } from '@nestjs/common';
import { ChecksService } from './checks.service.js';
import { HousekeepingService } from './housekeeping.service.js';
import { MonitorController } from './monitor.controller.js';
import { HealthController, SystemController } from './system.controller.js';

@Module({ controllers: [HealthController, MonitorController, SystemController], providers: [ChecksService, HousekeepingService] })
export class SystemModule {}
