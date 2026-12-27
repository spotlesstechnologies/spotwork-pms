import { Module } from '@nestjs/common';
import { ExecutiveController } from './executive.controller.js';
import { ExecutiveService } from './executive.service.js';

@Module({ controllers: [ExecutiveController], providers: [ExecutiveService] })
export class InsightsModule {}
