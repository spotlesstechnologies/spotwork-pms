import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectTasksController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [OrganisationModule],
  controllers: [ProjectsController, ProjectTasksController, TasksController],
  providers: [ProjectsService, TasksService],
})
export class ProjectsModule {}
