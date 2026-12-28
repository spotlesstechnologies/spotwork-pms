import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { MeasureService } from './measure.service.js';
import { SavedReportsService } from './saved-reports.service.js';

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService, MeasureService, SavedReportsService], exports: [MeasureService] })
export class AnalyticsModule {}
