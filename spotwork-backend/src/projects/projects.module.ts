import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { CalendarController, PlanningController } from './planning.controller.js';
import { PlanChange } from './plan-change.js';
import { PlanningService } from './planning.service.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { SprintsController } from './sprints.controller.js';
import { SprintsService } from './sprints.service.js';
import { ProjectTasksController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { WorkflowController } from './workflow.controller.js';
import { WorkflowService } from './workflow.service.js';

@Module({
  imports: [OrganisationModule],
  controllers: [
    ProjectsController,
    PlanningController,
    SprintsController,
    WorkflowController,
    ProjectTasksController,
    TasksController,
    CalendarController,
  ],
  providers: [ProjectsService, PlanningService, PlanChange, SprintsService, TasksService, WorkflowService],
})
export class ProjectsModule {}
