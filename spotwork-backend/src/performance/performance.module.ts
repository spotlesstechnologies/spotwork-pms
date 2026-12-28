import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { KpisService } from './kpis.service.js';
import { ObjectivesService } from './objectives.service.js';
import { PeopleService } from './people.service.js';
import { KpisController, ObjectivesController, PerformanceController } from './performance.controller.js';

@Module({
  imports: [AnalyticsModule, OrganisationModule],
  controllers: [ObjectivesController, KpisController, PerformanceController],
  providers: [ObjectivesService, KpisService, PeopleService],
})
export class PerformanceModule {}
