import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { ProjectTemplateDto, SaveTemplateDto } from './templates.dto.js';
import { TemplatesService } from './templates.service.js';

@ApiTags('Projects')
@Controller()
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  /** For people who create projects in the organisation, or in one of its departments. */
  @Get('project-templates') @RequirePermission('project.create')
  list(@Me() me: Principal): Promise<ProjectTemplateDto[]> {
    return this.templates.list(me);
  }

  @Delete('project-templates/:id') @RequirePermission('project.create') @HttpCode(204)
  async remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.templates.remove(me, id);
  }

  /** For the project's managers. */
  @Post('projects/:projectId/template') @HttpCode(204)
  async save(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: SaveTemplateDto): Promise<void> {
    await this.templates.save(me, projectId, dto);
  }
}
