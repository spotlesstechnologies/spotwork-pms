import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CalendarDto, CalendarQuery, CreateLabelDto, CreateMilestoneDto, UpdateLabelDto, UpdateMilestoneDto } from './planning.dto.js';
import { PlanningService } from './planning.service.js';
import { ProjectDto } from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** For project managers. The service answers only for projects the caller can see. */
@ApiTags('Projects')
@Controller('projects/:projectId')
export class PlanningController {
  constructor(
    private readonly planning: PlanningService,
    private readonly projects: ProjectsService,
  ) {}

  @Post('milestones')
  async createMilestone(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateMilestoneDto): Promise<ProjectDto> {
    await this.planning.createMilestone(me, projectId, dto);
    return this.projects.get(me, projectId);
  }

  @Patch('milestones/:id')
  async updateMilestone(
    @Me() me: Principal,
    @Id('projectId') projectId: string,
    @Id() id: string,
    @Body() dto: UpdateMilestoneDto,
  ): Promise<ProjectDto> {
    await this.planning.updateMilestone(me, projectId, id, dto);
    return this.projects.get(me, projectId);
  }

  @Delete('milestones/:id') @HttpCode(204)
  async deleteMilestone(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.planning.deleteMilestone(me, projectId, id);
  }

  @Post('labels')
  async createLabel(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateLabelDto): Promise<ProjectDto> {
    await this.planning.createLabel(me, projectId, dto);
    return this.projects.get(me, projectId);
  }

  @Patch('labels/:id')
  async updateLabel(
    @Me() me: Principal,
    @Id('projectId') projectId: string,
    @Id() id: string,
    @Body() dto: UpdateLabelDto,
  ): Promise<ProjectDto> {
    await this.planning.updateLabel(me, projectId, id, dto);
    return this.projects.get(me, projectId);
  }

  @Delete('labels/:id') @HttpCode(204)
  async deleteLabel(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.planning.deleteLabel(me, projectId, id);
  }
}

@ApiTags('Tasks')
@Controller('calendar')
export class CalendarController {
  constructor(private readonly planning: PlanningService) {}

  /** Tasks by due date and milestones, in projects the caller can see. */
  @Get()
  calendar(@Me() me: Principal, @Query() query: CalendarQuery): Promise<CalendarDto> {
    return this.planning.calendar(me, query);
  }
}
