import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { CalendarController, PlanningController } from './planning.controller.js';
import { PlanningService } from './planning.service.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectTasksController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [OrganisationModule],
  controllers: [ProjectsController, PlanningController, ProjectTasksController, TasksController, CalendarController],
  providers: [ProjectsService, PlanningService, TasksService],
})
export class ProjectsModule {}
