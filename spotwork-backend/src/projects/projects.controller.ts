import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import {
  CreateProjectDto,
  DeliveryQuery,
  DeliverySummaryDto,
  ProjectDto,
  ProjectPageDto,
  ProjectQuery,
  SetFavouriteDto,
  SetProjectMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

/**
 * Routes without @RequirePermission are open to project members, who may hold
 * no role at all. The service answers only for projects the caller can see.
 */
@ApiTags('Projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: ProjectQuery): Promise<ProjectPageDto> {
    return this.projects.list(me, query);
  }

  /** Delivery across every project the caller oversees. */
  @Get('delivery') @RequirePermission('project.read')
  delivery(@Me() me: Principal, @Query() query: DeliveryQuery): Promise<DeliverySummaryDto> {
    return this.projects.delivery(me, query.organisationId);
  }

  @Post() @RequirePermission('project.create')
  create(@Me() me: Principal, @Body() dto: CreateProjectDto): Promise<ProjectDto> {
    return this.projects.create(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectDto> {
    return this.projects.get(me, id);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectDto): Promise<ProjectDto> {
    return this.projects.update(me, id, dto);
  }

  @Post(':id/favourite') @HttpCode(204)
  async setFavourite(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetFavouriteDto): Promise<void> {
    await this.projects.setFavourite(me, id, dto.favourite);
  }

  @Post(':id/members') @HttpCode(200)
  setMember(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetProjectMemberDto): Promise<ProjectDto> {
    return this.projects.setMember(me, id, dto);
  }

  @Delete(':id/members/:userId') @HttpCode(204)
  async removeMember(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.projects.removeMember(me, id, userId);
  }
}
