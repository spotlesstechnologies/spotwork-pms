import { Module } from '@nestjs/common';
import { PeopleModule } from '../people/people.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { HandoverService } from './handover.service.js';
import { StaffChecklistsController } from './staff-checklists.controller.js';
import { StaffChecklistsService } from './staff-checklists.service.js';

@Module({
  imports: [PeopleModule, ProjectsModule],
  controllers: [StaffChecklistsController],
  providers: [StaffChecklistsService, HandoverService],
})
export class StaffChecklistsModule {}
