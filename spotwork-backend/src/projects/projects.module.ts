import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { CalendarController, PlanningController } from './planning.controller.js';
import { PlanChange } from './plan-change.js';
import { PlanningService } from './planning.service.js';
import { BudgetController } from './budget.controller.js';
import { BudgetService } from './budget.service.js';
import { RisksController } from './risks.controller.js';
import { RisksService } from './risks.service.js';
import { TaskNotesService } from './task-notes.service.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { SprintsController } from './sprints.controller.js';
import { SprintsService } from './sprints.service.js';
import { ProjectTasksController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TimelineController } from './timeline.controller.js';
import { TimelineService } from './timeline.service.js';
import { WorkflowController } from './workflow.controller.js';
import { WorkflowService } from './workflow.service.js';

@Module({
  imports: [OrganisationModule],
  controllers: [
    TimelineController,
    ProjectsController,
    PlanningController,
    SprintsController,
    WorkflowController,
    RisksController,
    BudgetController,
    ProjectTasksController,
    TasksController,
    CalendarController,
  ],
  providers: [ProjectsService, PlanningService, PlanChange, SprintsService, TasksService, TaskNotesService, WorkflowService, RisksService, BudgetService, TimelineService],
})
export class ProjectsModule {}
