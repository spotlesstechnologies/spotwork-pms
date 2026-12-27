import { Module } from '@nestjs/common';
import { HealthController, SystemController } from './system.controller.js';

@Module({ controllers: [HealthController, SystemController] })
export class SystemModule {}
