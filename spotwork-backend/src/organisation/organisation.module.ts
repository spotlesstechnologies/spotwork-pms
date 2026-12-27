import { Module } from '@nestjs/common';
import { DepartmentsController } from './departments.controller.js';
import { DepartmentsService } from './departments.service.js';
import { OrganisationsController } from './organisations.controller.js';
import { OrganisationsService } from './organisations.service.js';
import { ScopeService } from './scope.service.js';
import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  controllers: [OrganisationsController, DepartmentsController, TeamsController],
  providers: [OrganisationsService, DepartmentsService, TeamsService, ScopeService],
  exports: [ScopeService],
})
export class OrganisationModule {}
