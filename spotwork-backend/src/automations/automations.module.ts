import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { AutomationRunnerService } from './automation-runner.service.js';
import { AutomationsController } from './automations.controller.js';
import { AutomationsService } from './automations.service.js';

@Module({ imports: [ProjectsModule], controllers: [AutomationsController], providers: [AutomationsService, AutomationRunnerService], exports: [AutomationRunnerService] })
export class AutomationsModule {}
