import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { RoleGrantsService } from './role-grants.service.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';

@Module({
  imports: [IdentityModule, OrganisationModule],
  controllers: [EmployeesController, RolesController],
  providers: [EmployeesService, RoleGrantsService, RolesService],
  exports: [EmployeesService],
})
export class PeopleModule {}
