import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { ProjectDto } from './projects.dto.js';
import { ProjectsService } from './projects.service.js';
import { SaveWorkflowDto } from './workflow.dto.js';
import { WorkflowService } from './workflow.service.js';

@ApiTags('Projects')
@Controller('projects/:projectId/workflow')
export class WorkflowController {
  constructor(
    private readonly workflow: WorkflowService,
    private readonly projects: ProjectsService,
  ) {}

  /** Replaces the statuses and the moves between them. For project managers. */
  @Post() @HttpCode(200)
  async save(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: SaveWorkflowDto): Promise<ProjectDto> {
    await this.workflow.save(me, projectId, dto);
    return this.projects.get(me, projectId);
  }
}
